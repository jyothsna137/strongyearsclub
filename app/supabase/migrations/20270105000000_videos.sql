-- Private exercise videos. The files sit in a private storage bucket; members get a link that expires,
-- and only for videos their plan includes. The coach uploads and links a video to an exercise.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('videos', 'videos', false, 209715200, array['video/mp4']) on conflict (id) do nothing;

create table public.videos (
  id bigint generated always as identity primary key,
  title text not null check (length(title) between 1 and 80),
  path text not null unique check (path ~ '^[a-z0-9][a-z0-9-]{0,80}\.mp4$'),
  min_plan text not null default 'basic' check (min_plan in ('basic','premium','pro')),
  created_at timestamptz not null default now()
);
alter table public.plan_items add column video_id bigint references public.videos(id) on delete set null;

create function private.plan_rank(p text) returns int language sql immutable set search_path = '' as $$
  select case p when 'basic' then 1 when 'premium' then 2 when 'pro' then 3 else 99 end
$$;
-- May the person asking watch the video stored at this path? A coach always; a member only if their plan includes it.
create function private.can_watch(file text) returns boolean language sql stable security definer set search_path = '' as $$
  select private.is_coach() or exists (
    select 1 from public.videos v join public.profiles p on p.id = auth.uid()
    where v.path = file and p.role = 'member' and p.status in ('active','paused') and private.plan_rank(p.plan) >= private.plan_rank(v.min_plan))
$$;
revoke all on function private.plan_rank(text), private.can_watch(text) from public;
grant execute on function private.plan_rank(text), private.can_watch(text) to authenticated;

alter table public.videos enable row level security;
revoke all on public.videos from anon, authenticated;
grant select, insert, update, delete on public.videos to authenticated;
grant all on public.videos to service_role;
create policy "watchers read" on public.videos for select to authenticated using ((select private.can_watch(path)));
create policy "coach adds" on public.videos for insert to authenticated with check ((select private.is_coach()));
create policy "coach edits" on public.videos for update to authenticated using ((select private.is_coach())) with check ((select private.is_coach()));
create policy "coach removes" on public.videos for delete to authenticated using ((select private.is_coach()));

-- The files. Reading an object is what makes a signed link possible, so the same rule guards both.
create policy "videos: watchers read" on storage.objects for select to authenticated using (bucket_id = 'videos' and (select private.can_watch(name)));
create policy "videos: coach uploads" on storage.objects for insert to authenticated with check (bucket_id = 'videos' and (select private.is_coach()));
create policy "videos: coach removes" on storage.objects for delete to authenticated using (bucket_id = 'videos' and (select private.is_coach()));
