-- Check-ins for quiet members, from a fixed template. Plain code, not AI. The coach still reads, edits and sends each one.

-- The wording. Kind, no guilt, no day count, and one easy next step.
create function private.quiet_text(first_name text, quiet_days int) returns text language sql immutable set search_path = '' as $$
  select case when quiet_days < 10 then
    'Hi ' || first_name || ', just checking in. Busy weeks happen to everyone. If this one is full, a 10-minute workout still counts. ' ||
    'Mark your busy days under Your week in the app, and your workouts will move to fit.'
  else
    'Hi ' || first_name || ', your plan is still here whenever you are ready. There is nothing to catch up on. ' ||
    'We will start again with an easy week. Message me with a day that suits you and I will set it up.'
  end
$$;

-- The coach asks for a check-in for one member. It waits in Notes to check until the coach approves it.
create function public.draft_quiet(member uuid) returns bigint language plpgsql security definer set search_path = '' as $$
declare p public.profiles; last_day date; made bigint;
begin
  if not private.is_coach() then raise exception 'not allowed' using errcode = '42501'; end if;
  select * into p from public.profiles where id = member and role = 'member' and status = 'active';
  if not found then raise exception 'This member is not active. Check their status first.'; end if;
  -- Safety first: someone who reported a warning sign needs a call, not a template.
  if exists (select 1 from public.pain_reports r where r.member_id = member and r.area = 'warning' and r.closed_at is null) then
    raise exception 'This member reported a warning sign. Call them instead.';
  end if;
  select max(x.day) into last_day from (
    select w.day from public.workout_logs w where w.member_id = member union all select g.day from public.day_logs g where g.member_id = member) x;
  insert into public.ai_drafts(member_id, kind, week_start, body, model)
    values (member, 'quiet', date_trunc('week', current_date)::date,
      private.quiet_text(split_part(trim(p.name), ' ', 1), current_date - greatest(p.started_on, last_day)), 'template')
    on conflict (member_id, kind, week_start) do nothing returning id into made;
  if made is null then raise exception 'A check-in for this member was already written this week. Find it in Notes to check.'; end if;
  return made;
end $$;

-- Turning AI off withdraws waiting AI drafts only. Template check-ins are not AI, so they stay for the coach.
create or replace function public.set_ai_consent(granted boolean) returns void language plpgsql security definer set search_path = '' as $$
begin
  if granted is null then raise exception 'granted is required'; end if;
  update public.profiles set ai_consent = granted where id = auth.uid();
  if not found then raise exception 'not allowed' using errcode = '42501'; end if;
  insert into public.consents(member_id, kind, granted) values (auth.uid(), 'ai', granted);
  if not granted then update public.ai_drafts set status = 'rejected', reviewed_at = now() where member_id = auth.uid() and status = 'pending' and model is distinct from 'template'; end if;
end $$;

revoke all on function private.quiet_text(text, int) from public;
grant execute on function private.quiet_text(text, int) to authenticated;
revoke all on function public.draft_quiet(uuid) from public, anon, authenticated;
grant execute on function public.draft_quiet(uuid) to authenticated;
