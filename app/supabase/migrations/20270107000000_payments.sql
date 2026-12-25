-- Payments. Razorpay links are made on the server; Razorpay's signed webhook marks them paid, once.
-- The coach can also record UPI, bank or cash payments by hand. No card or bank details are ever stored.
-- A member's plan end is the latest date a paid payment covers. The app never pauses anyone by itself.

create table public.payments (
  id bigint generated always as identity primary key,
  member_id uuid references public.profiles(id) on delete set null,   -- the money record stays if a member is deleted, without the person
  amount_paise int not null check (amount_paise between 100 and 50000000),
  purpose text not null check (length(purpose) between 1 and 120),
  covers_until date not null,
  method text not null check (method in ('razorpay','upi','bank','cash')),
  status text not null default 'pending' check (status in ('pending','paid','cancelled','expired')),
  link_id text unique,
  link_url text check (link_url ~ '^https://'),
  razorpay_payment_id text unique,
  paid_at timestamptz,
  recorded_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  check (method = 'razorpay' or status = 'paid')
);
create index on public.payments(member_id);
create table public.webhook_events (       -- every Razorpay event id seen, so a repeat changes nothing
  event_id text primary key check (length(event_id) between 1 and 100),
  received_at timestamptz not null default now()
);

alter table public.payments enable row level security;
alter table public.webhook_events enable row level security;
revoke all on public.payments, public.webhook_events from anon, authenticated;
grant select on public.payments to authenticated;         -- changes only through the functions below and the server
grant all on public.payments, public.webhook_events to service_role;
create policy "read own or coach" on public.payments for select to authenticated using (member_id = auth.uid() or (select private.is_coach()));

-- UPI, bank transfer or cash, entered by the coach.
create function public.record_payment(member uuid, rupees numeric, paid_by text, about text, until date) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_coach() then raise exception 'not allowed' using errcode = '42501'; end if;
  if paid_by not in ('upi','bank','cash') then raise exception 'Choose UPI, bank transfer or cash.'; end if;
  if not exists (select 1 from public.profiles where id = member and role = 'member') then raise exception 'Choose a member first.'; end if;
  insert into public.payments(member_id, amount_paise, purpose, covers_until, method, status, paid_at, recorded_by)
    values (member, round(rupees * 100)::int, trim(about), until, paid_by, 'paid', now(), auth.uid());
end $$;

-- Called only by the razorpay-webhook server function, after it has checked the signature.
-- The event id is stored first: a repeated event does nothing. The amount must match the link.
create function public.record_razorpay(event text, what text, link text, payment text, paise int) returns text
language plpgsql security definer set search_path = '' as $$
declare p public.payments;
begin
  insert into public.webhook_events(event_id) values (event) on conflict do nothing;
  if not found then return 'repeat'; end if;
  select * into p from public.payments where link_id = link and method = 'razorpay' for update;
  if not found then return 'unknown link'; end if;
  if what = 'payment_link.paid' then
    if p.status = 'paid' then return 'already paid'; end if;
    if paise is distinct from p.amount_paise then return 'amount does not match';  end if;   -- left pending for the coach to check
    update public.payments set status = 'paid', razorpay_payment_id = payment, paid_at = now() where id = p.id;
    return 'paid';
  elsif what in ('payment_link.cancelled','payment_link.expired') and p.status = 'pending' then
    update public.payments set status = case what when 'payment_link.cancelled' then 'cancelled' else 'expired' end where id = p.id;
    return 'closed';
  end if;
  return 'ignored';
end $$;

-- When each member's paid time runs out.
create function private.plan_end(member uuid) returns date language sql stable security definer set search_path = '' as $$
  select max(covers_until) from public.payments where member_id = member and status = 'paid'
$$;

-- The coach's list, now with plans that end within 14 days or have ended.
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
  select 2, 'renew', p.id, p.name, (private.plan_end(p.id) - current_date)::text, null::bigint
    from public.profiles p where p.role = 'member' and p.status = 'active' and private.plan_end(p.id) - current_date <= 14
  union all
  select 3, 'draft', p.id, p.name, d.kind, d.id
    from public.ai_drafts d join public.profiles p on p.id = d.member_id where d.status = 'pending'
  order by 1, 4;
end $$;

revoke all on function public.record_payment(uuid, numeric, text, text, date), public.record_razorpay(text, text, text, text, int), private.plan_end(uuid) from public, anon, authenticated;
grant execute on function public.record_payment(uuid, numeric, text, text, date) to authenticated;
grant execute on function public.record_razorpay(text, text, text, text, int) to service_role;
grant execute on function private.plan_end(uuid) to authenticated, service_role;
