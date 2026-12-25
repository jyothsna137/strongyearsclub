-- Members can download their data and ask for it to be deleted. The coach confirms, then the delete-member
-- server function removes the login, and every linked row goes with it (on delete cascade).

create table public.data_requests (
  id bigint generated always as identity primary key,
  member_id uuid not null references public.profiles(id) on delete cascade,
  kind text not null default 'delete' check (kind in ('delete')),
  created_at timestamptz not null default now(),
  unique (member_id, kind)
);
alter table public.data_requests enable row level security;
revoke all on public.data_requests from anon, authenticated;
grant select on public.data_requests to authenticated;      -- changes only through the functions below
grant all on public.data_requests to service_role;
create policy "read own or coach" on public.data_requests for select to authenticated using (member_id = auth.uid() or (select private.is_coach()));

create function public.ask_deletion() returns void language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.profiles where id = auth.uid() and role = 'member') then raise exception 'not allowed' using errcode = '42501'; end if;
  insert into public.data_requests(member_id) values (auth.uid()) on conflict do nothing;
end $$;

create function public.cancel_deletion() returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'not allowed' using errcode = '42501'; end if;
  delete from public.data_requests where member_id = auth.uid();
end $$;

-- Everything the member logged or received, as one file. Coach notes and drafts stay private to the coach.
create function public.my_data() returns jsonb language plpgsql stable security definer set search_path = '' as $$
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
    'pain_reports', (select coalesce(jsonb_agg(to_jsonb(x) order by x.created_at), '[]') from public.pain_reports x where x.member_id = me),
    'messages', (select coalesce(jsonb_agg(to_jsonb(x) order by x.created_at), '[]') from public.messages x where x.member_id = me),
    'requests', (select coalesce(jsonb_agg(to_jsonb(x) order by x.created_at), '[]') from public.data_requests x where x.member_id = me));
end $$;

-- The coach's list, now with deletion requests next to pain reports.
create or replace function public.coach_today() returns table (urgency int, kind text, member_id uuid, name text, detail text, ref bigint)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_coach() then raise exception 'not allowed' using errcode = '42501'; end if;
  return query
  select case when r.area = 'warning' then 0 else 1 end, 'pain', p.id, p.name, r.area, r.id
    from public.pain_reports r join public.profiles p on p.id = r.member_id where r.closed_at is null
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
  select 3, 'draft', p.id, p.name, d.kind, d.id
    from public.ai_drafts d join public.profiles p on p.id = d.member_id where d.status = 'pending'
  order by 1, 4;
end $$;

revoke all on function public.ask_deletion(), public.cancel_deletion(), public.my_data() from public, anon, authenticated;
grant execute on function public.ask_deletion(), public.cancel_deletion(), public.my_data() to authenticated;
