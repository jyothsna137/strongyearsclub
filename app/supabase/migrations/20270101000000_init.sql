-- Strong Years Club: phase 1. Every table has row-level security.
create schema if not exists private;

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  name text not null check (length(name) between 1 and 60),
  role text not null default 'member' check (role in ('member','coach')),
  plan text not null default 'premium' check (plan in ('basic','premium','pro')),
  status text not null default 'active' check (status in ('active','paused','left')),
  started_on date not null default current_date,
  ai_consent boolean not null default false,
  created_at timestamptz not null default now()
);
create table public.consents (            -- append-only history of every yes and no
  id bigint generated always as identity primary key,
  member_id uuid not null references public.profiles(id) on delete cascade,
  kind text not null check (kind in ('ai')),
  granted boolean not null,
  at timestamptz not null default now()
);
create table public.plan_items (
  id bigint generated always as identity primary key,
  member_id uuid not null references public.profiles(id) on delete cascade,
  name text not null check (length(name) between 1 and 80),
  sets int not null check (sets between 1 and 10),
  reps text not null check (length(reps) <= 20),
  kg numeric(5,1) check (kg between 0 and 500),
  position int not null default 0,
  active boolean not null default true
);
create index on public.plan_items(member_id);
create table public.workout_logs (
  member_id uuid not null references public.profiles(id) on delete cascade,
  day date not null,
  item_id bigint not null references public.plan_items(id) on delete cascade,
  sets_done int not null check (sets_done between 0 and 10),
  primary key (member_id, day, item_id)
);
create table public.day_logs (
  member_id uuid not null references public.profiles(id) on delete cascade,
  day date not null,
  energy int check (energy between 1 and 5),
  habits text[] not null default '{}' check (habits <@ array['sleep','steps','protein','screens']),
  primary key (member_id, day)
);
create table public.pain_reports (
  id bigint generated always as identity primary key,
  member_id uuid not null references public.profiles(id) on delete cascade,
  area text not null check (area in ('back','knee','shoulder','neck','other','warning')),
  closed_at timestamptz,
  created_at timestamptz not null default now()
);
create index on public.pain_reports(member_id) where closed_at is null;
create table public.coach_notes (
  member_id uuid primary key references public.profiles(id) on delete cascade,
  body text not null default '' check (length(body) <= 4000),
  updated_at timestamptz not null default now()
);
create table public.ai_drafts (           -- coach only. Members never see a draft.
  id bigint generated always as identity primary key,
  member_id uuid not null references public.profiles(id) on delete cascade,
  kind text not null check (kind in ('weekly','quiet')),
  week_start date not null,
  body text not null check (length(body) <= 2000),
  model text,
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  sent_body text,
  reviewed_by uuid references public.profiles(id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  unique (member_id, kind, week_start)
);
create table public.messages (            -- what the member actually receives
  id bigint generated always as identity primary key,
  member_id uuid not null references public.profiles(id) on delete cascade,
  body text not null check (length(body) between 1 and 2000),
  created_at timestamptz not null default now()
);
create index on public.messages(member_id, created_at desc);

-- Who is asking? Coach access needs the role AND a completed second sign-in step (aal2).
create function private.is_coach() returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce(auth.jwt()->>'aal','') = 'aal2'
     and exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'coach' and p.status = 'active')
$$;
create function private.is_active_member() returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles p where p.id = auth.uid() and p.status = 'active')
$$;
create function private.owns_item(item bigint) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.plan_items i where i.id = item and i.member_id = auth.uid())
$$;
revoke all on all functions in schema private from public;
grant usage on schema private to authenticated;
grant execute on all functions in schema private to authenticated;

alter table public.profiles enable row level security;
alter table public.consents enable row level security;
alter table public.plan_items enable row level security;
alter table public.workout_logs enable row level security;
alter table public.day_logs enable row level security;
alter table public.pain_reports enable row level security;
alter table public.coach_notes enable row level security;
alter table public.ai_drafts enable row level security;
alter table public.messages enable row level security;

revoke all on all tables in schema public from anon, authenticated;
grant select on public.profiles, public.consents, public.plan_items, public.workout_logs, public.day_logs, public.pain_reports, public.coach_notes, public.ai_drafts, public.messages to authenticated;
grant update (name, plan, status) on public.profiles to authenticated;       -- never role or consent
grant insert, update on public.plan_items, public.workout_logs, public.day_logs, public.coach_notes to authenticated;
grant insert (member_id, area) on public.pain_reports to authenticated;
grant insert (member_id, body) on public.messages to authenticated;
grant all on all tables in schema public to service_role;
grant usage on all sequences in schema public to authenticated, service_role;

create policy "read own or coach" on public.profiles for select to authenticated using (id = auth.uid() or (select private.is_coach()));
create policy "coach edits" on public.profiles for update to authenticated using ((select private.is_coach())) with check ((select private.is_coach()));
create policy "read own or coach" on public.consents for select to authenticated using (member_id = auth.uid() or (select private.is_coach()));
create policy "read own or coach" on public.plan_items for select to authenticated using (member_id = auth.uid() or (select private.is_coach()));
create policy "coach adds" on public.plan_items for insert to authenticated with check ((select private.is_coach()));
create policy "coach edits" on public.plan_items for update to authenticated using ((select private.is_coach())) with check ((select private.is_coach()));
create policy "read own or coach" on public.workout_logs for select to authenticated using (member_id = auth.uid() or (select private.is_coach()));
create policy "member logs" on public.workout_logs for insert to authenticated with check (member_id = auth.uid() and (select private.is_active_member()) and private.owns_item(item_id));
create policy "member edits" on public.workout_logs for update to authenticated using (member_id = auth.uid()) with check (member_id = auth.uid() and (select private.is_active_member()) and private.owns_item(item_id));
create policy "read own or coach" on public.day_logs for select to authenticated using (member_id = auth.uid() or (select private.is_coach()));
create policy "member logs" on public.day_logs for insert to authenticated with check (member_id = auth.uid() and (select private.is_active_member()));
create policy "member edits" on public.day_logs for update to authenticated using (member_id = auth.uid()) with check (member_id = auth.uid() and (select private.is_active_member()));
create policy "read own or coach" on public.pain_reports for select to authenticated using (member_id = auth.uid() or (select private.is_coach()));
create policy "member reports" on public.pain_reports for insert to authenticated with check (member_id = auth.uid());
create policy "coach reads" on public.coach_notes for select to authenticated using ((select private.is_coach()));
create policy "coach adds" on public.coach_notes for insert to authenticated with check ((select private.is_coach()));
create policy "coach edits" on public.coach_notes for update to authenticated using ((select private.is_coach())) with check ((select private.is_coach()));
create policy "coach reads" on public.ai_drafts for select to authenticated using ((select private.is_coach()));
create policy "read own or coach" on public.messages for select to authenticated using (member_id = auth.uid() or (select private.is_coach()));
create policy "coach sends" on public.messages for insert to authenticated with check ((select private.is_coach()));

-- Member turns AI use on or off. Both the current value and the history are kept.
create function public.set_ai_consent(granted boolean) returns void language plpgsql security definer set search_path = '' as $$
begin
  if granted is null then raise exception 'granted is required'; end if;
  update public.profiles set ai_consent = granted where id = auth.uid();
  if not found then raise exception 'not allowed' using errcode = '42501'; end if;
  insert into public.consents(member_id, kind, granted) values (auth.uid(), 'ai', granted);
  if not granted then update public.ai_drafts set status = 'rejected', reviewed_at = now() where member_id = auth.uid() and status = 'pending'; end if;
end $$;

-- The only way a draft becomes a message.
create function public.review_draft(draft bigint, approve boolean, final_body text default null) returns void language plpgsql security definer set search_path = '' as $$
declare d public.ai_drafts;
begin
  if not private.is_coach() then raise exception 'not allowed' using errcode = '42501'; end if;
  select * into d from public.ai_drafts where id = draft and status = 'pending' for update;
  if not found then raise exception 'This draft was already reviewed'; end if;
  if approve then
    insert into public.messages(member_id, body) values (d.member_id, coalesce(nullif(trim(final_body), ''), d.body));
  end if;
  update public.ai_drafts set status = case when approve then 'approved' else 'rejected' end,
    sent_body = case when approve then coalesce(nullif(trim(final_body), ''), d.body) end,
    reviewed_by = auth.uid(), reviewed_at = now() where id = draft;
end $$;

create function public.close_pain(report bigint) returns void language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_coach() then raise exception 'not allowed' using errcode = '42501'; end if;
  update public.pain_reports set closed_at = now() where id = report and closed_at is null;
end $$;

-- Rajath's list. Plain rules decide who needs attention, not AI.
create function public.coach_today() returns table (urgency int, kind text, member_id uuid, name text, detail text, ref bigint)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_coach() then raise exception 'not allowed' using errcode = '42501'; end if;
  return query
  select case when r.area = 'warning' then 0 else 1 end, 'pain', p.id, p.name, r.area, r.id
    from public.pain_reports r join public.profiles p on p.id = r.member_id where r.closed_at is null
  union all
  select 2, 'quiet', p.id, p.name, (current_date - greatest(p.started_on, l.last))::text, null::bigint
    from public.profiles p
    left join lateral (select max(x.day) as last from (
      select w.day from public.workout_logs w where w.member_id = p.id union all select g.day from public.day_logs g where g.member_id = p.id) x) l on true
    where p.role = 'member' and p.status = 'active' and current_date - greatest(p.started_on, l.last) >= 4
  union all
  select 3, 'draft', p.id, p.name, d.kind, d.id
    from public.ai_drafts d join public.profiles p on p.id = d.member_id where d.status = 'pending'
  order by 1, 4;
end $$;

-- Numbers the weekly agent is allowed to see. No name, email, notes or pain details.
create function public.week_facts(member uuid, from_day date) returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'workout_days', (select count(distinct w.day) from public.workout_logs w where w.member_id = member and w.sets_done > 0 and w.day >= from_day and w.day < from_day + 7),
    'sets_done', (select coalesce(sum(w.sets_done),0) from public.workout_logs w where w.member_id = member and w.day >= from_day and w.day < from_day + 7),
    'average_energy', (select round(avg(g.energy),1) from public.day_logs g where g.member_id = member and g.day >= from_day and g.day < from_day + 7),
    'habit_days', (select coalesce(jsonb_object_agg(h, n), '{}') from (select h, count(*) n from public.day_logs g, unnest(g.habits) h where g.member_id = member and g.day >= from_day and g.day < from_day + 7 group by h) t),
    'days_logged', (select count(*) from public.day_logs g where g.member_id = member and g.day >= from_day and g.day < from_day + 7))
$$;

revoke all on all functions in schema public from public, anon, authenticated;
grant execute on function public.set_ai_consent(boolean), public.review_draft(bigint, boolean, text), public.close_pain(bigint), public.coach_today() to authenticated;
grant execute on function public.week_facts(uuid, date) to service_role;
