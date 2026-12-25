-- Food journal (Premium and Pro). Text only: no photos and no calorie counts.
-- A plain-code check looks for signs of extreme dieting. A match skips AI and asks the coach to check in personally;
-- the member sees a kind, normal screen. AI tips are drafts in ai_drafts; only the coach's approval shows one under the meal.

create table public.meals (
  id bigint generated always as identity primary key,
  member_id uuid not null references public.profiles(id) on delete cascade,
  day date not null default current_date,
  slot text not null check (slot in ('breakfast','lunch','dinner','snack')),
  body text not null check (length(trim(body)) between 1 and 300),
  coach_note text check (length(coach_note) <= 600),          -- written or approved by the coach, shown under the meal
  created_at timestamptz not null default now()
);
create index on public.meals(member_id, day);
create table public.food_flags (            -- coach only. Members never see a flag.
  id bigint generated always as identity primary key,
  member_id uuid not null references public.profiles(id) on delete cascade,
  reason text not null check (reason in ('risk','skipping')),
  created_at timestamptz not null default now(),
  closed_at timestamptz
);
create unique index on public.food_flags(member_id) where closed_at is null;

-- AI tips for a meal are drafts like the others, tied to the meal.
alter table public.ai_drafts drop constraint ai_drafts_kind_check;
alter table public.ai_drafts add constraint ai_drafts_kind_check check (kind in ('weekly','quiet','meal'));
alter table public.ai_drafts add column meal_id bigint references public.meals(id) on delete cascade;
alter table public.ai_drafts add constraint ai_drafts_meal_check check ((kind = 'meal') = (meal_id is not null));
alter table public.ai_drafts drop constraint ai_drafts_member_id_kind_week_start_key;
create unique index ai_drafts_one_per_week on public.ai_drafts(member_id, kind, week_start) where kind <> 'meal';
create unique index ai_drafts_one_per_meal on public.ai_drafts(meal_id) where meal_id is not null;

-- The words to look for. Plain code, reviewed by the coach. 'risk' needs one entry; 'skip' needs 3 days in a week.
-- Fasting on its own is not counted: many members fast for religious reasons.
create function private.food_signal(t text) returns text language sql immutable set search_path = '' as $$
  select case
    when t ~* '(laxative|purg|throw(ing)? up|threw up|made myself (sick|vomit)|vomit|diet pill|fat burner|starv|hate my body|punish(ing)? myself)' then 'risk'
    when t ~* '(skipped|skip (breakfast|lunch|dinner|meals?)|did ?n.?t eat|ate nothing|had nothing|no food|only water|just water|only (black )?coffee|just (black )?coffee)' then 'skip'
  end
$$;
create function private.check_meal() returns trigger language plpgsql security definer set search_path = '' as $$
declare s text := private.food_signal(new.body);
begin
  if s = 'risk' or (s = 'skip' and (select count(distinct m.day) from public.meals m where m.member_id = new.member_id and m.day > new.day - 7 and private.food_signal(m.body) = 'skip') >= 3) then
    insert into public.food_flags(member_id, reason) values (new.member_id, case s when 'risk' then 'risk' else 'skipping' end) on conflict (member_id) where closed_at is null do nothing;
  end if;
  return null;
end $$;
create trigger check_meal after insert on public.meals for each row execute function private.check_meal();

alter table public.meals enable row level security;
alter table public.food_flags enable row level security;
revoke all on public.meals, public.food_flags from anon, authenticated;
grant select on public.meals to authenticated;
grant insert (member_id, day, slot, body) on public.meals to authenticated;    -- never coach_note
grant delete on public.meals to authenticated;
grant select on public.food_flags to authenticated;
grant all on public.meals, public.food_flags to service_role;
create policy "read own or coach" on public.meals for select to authenticated using (member_id = auth.uid() or (select private.is_coach()));
create policy "member logs" on public.meals for insert to authenticated with check (member_id = auth.uid() and day between current_date - 7 and current_date
  and exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'member' and p.status = 'active' and private.plan_rank(p.plan) >= 2));
create policy "member removes" on public.meals for delete to authenticated using (member_id = auth.uid());
create policy "coach reads" on public.food_flags for select to authenticated using ((select private.is_coach()));

-- The coach writes their own note under a meal, or closes a flag after checking in.
create function public.set_meal_note(meal bigint, note text) returns void language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_coach() then raise exception 'not allowed' using errcode = '42501'; end if;
  update public.meals set coach_note = nullif(trim(note), '') where id = meal;
end $$;
create function public.close_food_flag(flag bigint) returns void language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_coach() then raise exception 'not allowed' using errcode = '42501'; end if;
  update public.food_flags set closed_at = now() where id = flag and closed_at is null;
end $$;

-- The only meals the food agent may see: members who allow AI, Premium and up, no open flag, no draft yet,
-- and no warning words. The meal text only: no name, email, notes or pain.
create function public.meals_for_ai(since date) returns table (meal_id bigint, member_id uuid, slot text, body text)
language sql stable security definer set search_path = '' as $$
  select m.id, m.member_id, m.slot, m.body from public.meals m join public.profiles p on p.id = m.member_id
  where m.day >= since and m.coach_note is null and p.ai_consent and p.status = 'active' and private.plan_rank(p.plan) >= 2
    and private.food_signal(m.body) is null
    and not exists (select 1 from public.food_flags f where f.member_id = m.member_id and f.closed_at is null)
    and not exists (select 1 from public.ai_drafts d where d.meal_id = m.id)
  order by m.id limit 200
$$;

-- Quiet check-ins: same as before, with the new one-per-week rule.
create or replace function public.draft_quiet(member uuid) returns bigint language plpgsql security definer set search_path = '' as $$
declare p public.profiles; last_day date; made bigint;
begin
  if not private.is_coach() then raise exception 'not allowed' using errcode = '42501'; end if;
  select * into p from public.profiles where id = member and role = 'member' and status = 'active';
  if not found then raise exception 'This member is not active. Check their status first.'; end if;
  if exists (select 1 from public.pain_reports r where r.member_id = member and r.area = 'warning' and r.closed_at is null) then
    raise exception 'This member reported a warning sign. Call them instead.';
  end if;
  select max(x.day) into last_day from (
    select w.day from public.workout_logs w where w.member_id = member union all select g.day from public.day_logs g where g.member_id = member) x;
  insert into public.ai_drafts(member_id, kind, week_start, body, model)
    values (member, 'quiet', date_trunc('week', current_date)::date,
      private.quiet_text(split_part(trim(p.name), ' ', 1), current_date - greatest(p.started_on, last_day)), 'template')
    on conflict (member_id, kind, week_start) where kind <> 'meal' do nothing returning id into made;
  if made is null then raise exception 'A check-in for this member was already written this week. Find it in Notes to check.'; end if;
  return made;
end $$;

-- Still the only way a draft reaches a member: a message, or for a meal tip, the note under that meal.
create or replace function public.review_draft(draft bigint, approve boolean, final_body text default null) returns void language plpgsql security definer set search_path = '' as $$
declare d public.ai_drafts; final text;
begin
  if not private.is_coach() then raise exception 'not allowed' using errcode = '42501'; end if;
  select * into d from public.ai_drafts where id = draft and status = 'pending' for update;
  if not found then raise exception 'This draft was already reviewed'; end if;
  final := coalesce(nullif(trim(final_body), ''), d.body);
  if approve and d.kind = 'meal' then update public.meals set coach_note = left(final, 600) where id = d.meal_id;
  elsif approve then insert into public.messages(member_id, body) values (d.member_id, final);
  end if;
  update public.ai_drafts set status = case when approve then 'approved' else 'rejected' end,
    sent_body = case when approve then final end, reviewed_by = auth.uid(), reviewed_at = now() where id = draft;
end $$;

-- The coach's list, now with food check-ins next to pain reports.
create or replace function public.coach_today() returns table (urgency int, kind text, member_id uuid, name text, detail text, ref bigint)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_coach() then raise exception 'not allowed' using errcode = '42501'; end if;
  return query
  select case when r.area = 'warning' then 0 else 1 end, 'pain', p.id, p.name, r.area, r.id
    from public.pain_reports r join public.profiles p on p.id = r.member_id where r.closed_at is null
  union all
  select 1, 'food', p.id, p.name, f.reason, f.id
    from public.food_flags f join public.profiles p on p.id = f.member_id where f.closed_at is null
  union all
  select 1, 'delete', p.id, p.name, to_char(d.created_at, 'YYYY-MM-DD'), d.id
    from public.data_requests d join public.profiles p on p.id = d.member_id
  union all
  select 2, 'quiet', p.id, p.name, (current_date - greatest(p.started_on, l.last))::text, null::bigint
    from public.profiles p
    left join lateral (select max(x.day) as last from (
      select w.day from public.workout_logs w where w.member_id = p.id union all select g.day from public.day_logs g where g.member_id = p.id) x) l on true
    where p.role = 'member' and p.status = 'active' and current_date - greatest(p.started_on, l.last) >= 4
  union all
  select 2, 'renew', p.id, p.name, (private.plan_end(p.id) - current_date)::text, null::bigint
    from public.profiles p where p.role = 'member' and p.status = 'active' and private.plan_end(p.id) - current_date <= 14
  union all
  select 3, 'draft', p.id, p.name, d.kind, d.id
    from public.ai_drafts d join public.profiles p on p.id = d.member_id where d.status = 'pending'
  order by 1, 4;
end $$;

-- The member's data copy now includes their food journal.
create or replace function public.my_data() returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'not allowed' using errcode = '42501'; end if;
  return jsonb_build_object(
    'exported_at', now(),
    'profile', (select to_jsonb(p) from public.profiles p where p.id = me),
    'consents', (select coalesce(jsonb_agg(to_jsonb(x) order by x.at), '[]') from public.consents x where x.member_id = me),
    'exercises', (select coalesce(jsonb_agg(to_jsonb(x) order by x.workout, x.position, x.id), '[]') from public.plan_items x where x.member_id = me),
    'workouts', (select coalesce(jsonb_agg(to_jsonb(x) order by x.day, x.item_id), '[]') from public.workout_logs x where x.member_id = me),
    'days', (select coalesce(jsonb_agg(to_jsonb(x) order by x.day), '[]') from public.day_logs x where x.member_id = me),
    'week_plan', (select coalesce(jsonb_agg(to_jsonb(x) order by x.day), '[]') from public.week_days x where x.member_id = me),
    'meals', (select coalesce(jsonb_agg(jsonb_build_object('day', x.day, 'slot', x.slot, 'body', x.body, 'coach_note', x.coach_note) order by x.day, x.id), '[]') from public.meals x where x.member_id = me),
    'pain_reports', (select coalesce(jsonb_agg(to_jsonb(x) order by x.created_at), '[]') from public.pain_reports x where x.member_id = me),
    'messages', (select coalesce(jsonb_agg(to_jsonb(x) order by x.created_at), '[]') from public.messages x where x.member_id = me),
    'payments', (select coalesce(jsonb_agg(jsonb_build_object('amount_paise', x.amount_paise, 'purpose', x.purpose, 'covers_until', x.covers_until, 'method', x.method, 'status', x.status, 'paid_at', x.paid_at) order by x.created_at), '[]') from public.payments x where x.member_id = me),
    'requests', (select coalesce(jsonb_agg(to_jsonb(x) order by x.created_at), '[]') from public.data_requests x where x.member_id = me));
end $$;

revoke all on function private.food_signal(text), private.check_meal(), public.set_meal_note(bigint, text), public.close_food_flag(bigint), public.meals_for_ai(date) from public, anon, authenticated;
grant execute on function private.food_signal(text) to authenticated, service_role;
grant execute on function public.set_meal_note(bigint, text), public.close_food_flag(bigint) to authenticated;
grant execute on function public.meals_for_ai(date) to service_role;
