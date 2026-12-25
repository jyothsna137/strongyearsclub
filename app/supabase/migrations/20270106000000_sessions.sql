-- Session booking. The coach opens slots; members book and cancel through functions that lock the slot,
-- so two people can never take the last place. The meeting link is shown only to people who booked.

create table public.sessions (
  id bigint generated always as identity primary key,
  kind text not null check (kind in ('group','one_to_one','call')),
  title text not null check (length(title) between 1 and 80),
  starts_at timestamptz not null,
  minutes int not null default 45 check (minutes between 10 and 180),
  capacity int not null check (capacity between 1 and 50),
  min_plan text not null default 'premium' check (min_plan in ('basic','premium','pro')),
  cancelled boolean not null default false,
  created_at timestamptz not null default now(),
  check (kind = 'group' or capacity = 1)
);
create index on public.sessions(starts_at);
create table public.session_links (       -- separate, so the link can have its own, stricter rule
  session_id bigint primary key references public.sessions(id) on delete cascade,
  url text not null check (url ~ '^https://[^\s<>"]+$' and length(url) <= 300)
);
create table public.bookings (
  session_id bigint not null references public.sessions(id) on delete cascade,
  member_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (session_id, member_id)
);
create index on public.bookings(member_id);

alter table public.sessions enable row level security;
alter table public.session_links enable row level security;
alter table public.bookings enable row level security;
revoke all on public.sessions, public.session_links, public.bookings from anon, authenticated;
grant select, insert, update on public.sessions to authenticated;
grant select, insert, update, delete on public.session_links to authenticated;
grant select on public.bookings to authenticated;          -- booking and cancelling only through the functions below
grant all on public.sessions, public.session_links, public.bookings to service_role;

create policy "coach reads" on public.sessions for select to authenticated using ((select private.is_coach()));
create policy "coach adds" on public.sessions for insert to authenticated with check ((select private.is_coach()));
create policy "coach edits" on public.sessions for update to authenticated using ((select private.is_coach())) with check ((select private.is_coach()));
create policy "coach or booked reads" on public.session_links for select to authenticated using ((select private.is_coach()) or exists (select 1 from public.bookings b where b.session_id = session_links.session_id and b.member_id = auth.uid()));
create policy "coach adds" on public.session_links for insert to authenticated with check ((select private.is_coach()));
create policy "coach edits" on public.session_links for update to authenticated using ((select private.is_coach())) with check ((select private.is_coach()));
create policy "coach removes" on public.session_links for delete to authenticated using ((select private.is_coach()));
create policy "read own or coach" on public.bookings for select to authenticated using (member_id = auth.uid() or (select private.is_coach()));

-- What a member may see: upcoming sessions their plan includes, places left (never who booked), and the link once booked.
create function public.open_sessions() returns table (id bigint, kind text, title text, starts_at timestamptz, minutes int, places_left int, booked boolean, link text)
language sql stable security definer set search_path = '' as $$
  select s.id, s.kind, s.title, s.starts_at, s.minutes,
    s.capacity - (select count(*)::int from public.bookings b where b.session_id = s.id),
    exists (select 1 from public.bookings b where b.session_id = s.id and b.member_id = auth.uid()),
    case when exists (select 1 from public.bookings b where b.session_id = s.id and b.member_id = auth.uid()) then (select l.url from public.session_links l where l.session_id = s.id) end
  from public.sessions s join public.profiles p on p.id = auth.uid()
  where not s.cancelled and s.starts_at > now() - make_interval(mins => s.minutes) and p.role = 'member' and p.status = 'active'
    and private.plan_rank(p.plan) >= private.plan_rank(s.min_plan)
  order by s.starts_at
$$;

create function public.book_session(session bigint) returns void language plpgsql security definer set search_path = '' as $$
declare s public.sessions; taken int;
begin
  if not exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'member' and p.status = 'active') then raise exception 'not allowed' using errcode = '42501'; end if;
  select * into s from public.sessions where id = session for update;   -- one booking at a time for this slot
  if not found or s.cancelled then raise exception 'This session is no longer on. Choose another one.'; end if;
  if s.starts_at <= now() then raise exception 'This session has already started. Choose another one.'; end if;
  if not exists (select 1 from public.profiles p where p.id = auth.uid() and private.plan_rank(p.plan) >= private.plan_rank(s.min_plan)) then
    raise exception 'Your plan does not include this session. Message your coach to ask about it.'; end if;
  if exists (select 1 from public.bookings b where b.session_id = session and b.member_id = auth.uid()) then return; end if;
  select count(*) into taken from public.bookings b where b.session_id = session;
  if taken >= s.capacity then raise exception 'This session just filled up. Choose another one.'; end if;
  insert into public.bookings(session_id, member_id) values (session, auth.uid());
end $$;

create function public.cancel_booking(session bigint) returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'not allowed' using errcode = '42501'; end if;
  if exists (select 1 from public.sessions s where s.id = session and s.starts_at <= now()) then raise exception 'This session has already started, so it can no longer be cancelled.'; end if;
  delete from public.bookings where session_id = session and member_id = auth.uid();
end $$;

-- The coach opens a slot and its meeting link together.
create function public.open_session(session_kind text, session_title text, starts timestamptz, length_minutes int, places int, plan_needed text, link text default null) returns bigint
language plpgsql security definer set search_path = '' as $$
declare made bigint;
begin
  if not private.is_coach() then raise exception 'not allowed' using errcode = '42501'; end if;
  if starts <= now() then raise exception 'Choose a time in the future.'; end if;
  insert into public.sessions(kind, title, starts_at, minutes, capacity, min_plan) values (session_kind, trim(session_title), starts, length_minutes, places, plan_needed) returning id into made;
  if nullif(trim(link), '') is not null then insert into public.session_links values (made, trim(link)); end if;
  return made;
end $$;

-- Cancelling tells everyone who booked, in plain words. No AI.
create function public.cancel_session(session bigint) returns void language plpgsql security definer set search_path = '' as $$
declare s public.sessions;
begin
  if not private.is_coach() then raise exception 'not allowed' using errcode = '42501'; end if;
  update public.sessions set cancelled = true where id = session and not cancelled returning * into s;
  if not found then return; end if;
  insert into public.messages(member_id, body)
    select b.member_id, 'Your session "' || s.title || '" on ' || to_char(s.starts_at at time zone 'Asia/Kolkata', 'FMDay FMDD Mon "at" FMHH12:MI AM') ||
      ' is cancelled. Your coach will let you know about a new time.'
    from public.bookings b where b.session_id = session;
end $$;

-- The coach's view: upcoming slots with who booked and the link.
create function public.coach_sessions() returns table (id bigint, kind text, title text, starts_at timestamptz, minutes int, capacity int, min_plan text, cancelled boolean, link text, booked text[])
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_coach() then raise exception 'not allowed' using errcode = '42501'; end if;
  return query select s.id, s.kind, s.title, s.starts_at, s.minutes, s.capacity, s.min_plan, s.cancelled, l.url,
    coalesce((select array_agg(p.name order by b.created_at) from public.bookings b join public.profiles p on p.id = b.member_id where b.session_id = s.id), '{}')
    from public.sessions s left join public.session_links l on l.session_id = s.id
    where s.starts_at > now() - interval '1 day' order by s.starts_at;
end $$;

revoke all on function public.open_sessions(), public.book_session(bigint), public.cancel_booking(bigint), public.open_session(text, text, timestamptz, int, int, text, text), public.cancel_session(bigint), public.coach_sessions() from public, anon, authenticated;
grant execute on function public.open_sessions(), public.book_session(bigint), public.cancel_booking(bigint), public.open_session(text, text, timestamptz, int, int, text, text), public.cancel_session(bigint), public.coach_sessions() to authenticated;
