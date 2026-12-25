-- Work week planner: the member marks each day free, busy or travel, and the app moves three workouts.
create table public.week_days (
  member_id uuid not null references public.profiles(id) on delete cascade,
  day date not null,
  state text not null check (state in ('free','busy','travel')),
  primary key (member_id, day)
);
alter table public.week_days enable row level security;
grant select, insert, update on public.week_days to authenticated;
grant all on public.week_days to service_role;
create policy "read own or coach" on public.week_days for select to authenticated using (member_id = auth.uid() or (select private.is_coach()));
create policy "member plans" on public.week_days for insert to authenticated with check (member_id = auth.uid() and (select private.is_active_member()));
create policy "member edits" on public.week_days for update to authenticated using (member_id = auth.uid()) with check (member_id = auth.uid() and (select private.is_active_member()));

-- The coach puts each exercise in workout 1, 2 or 3. Existing exercises start in workout 1.
alter table public.plan_items add column workout int not null default 1 check (workout between 1 and 3);
