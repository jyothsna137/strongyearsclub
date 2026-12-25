// A real Postgres engine in memory, with the small parts of Supabase that the migration needs.
import { PGlite } from '@electric-sql/pglite';
import { readFileSync, readdirSync } from 'node:fs';
const dir = new URL('../supabase/migrations/', import.meta.url);
export async function makeDb() {
  const db = new PGlite({ parsers: { 1082: v => v, 1700: Number } });   // dates and numbers as the real API sends them
  await db.exec(`create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
    create schema auth; create table auth.users(id uuid primary key default gen_random_uuid(), email text unique);
    create function auth.jwt() returns jsonb language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claims', true),''),'{}')::jsonb $$;
    create function auth.uid() returns uuid language sql stable as $$ select nullif(auth.jwt()->>'sub','')::uuid $$;
    grant usage on schema auth, public to anon, authenticated, service_role; grant execute on all functions in schema auth to anon, authenticated, service_role;
    create schema storage; grant usage on schema storage to anon, authenticated, service_role;
    create table storage.buckets(id text primary key, name text not null, public boolean default false, file_size_limit bigint, allowed_mime_types text[]);
    create table storage.objects(id uuid primary key default gen_random_uuid(), bucket_id text references storage.buckets(id), name text not null, owner uuid default auth.uid(), created_at timestamptz default now(), unique (bucket_id, name));
    alter table storage.objects enable row level security; grant select on storage.buckets to anon, authenticated; grant all on storage.objects to anon, authenticated, service_role;`);
  for (const f of readdirSync(dir).filter(f => f.endsWith('.sql')).sort()) await db.exec(readFileSync(new URL(f, dir), 'utf8'));
  return db;
}
// Run queries exactly as a signed-in person would, with row-level security on.
export const as = (db, claims, fn) => db.transaction(async tx => {
  await tx.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify(claims ?? {})]);
  await tx.exec(`set local role ${claims?.role === 'service_role' ? 'service_role' : claims?.sub ? 'authenticated' : 'anon'}`);
  return fn(tx);
});
export async function person(db, email, name, role = 'member', extra = {}) {
  const id = (await db.query('insert into auth.users(email) values ($1) returning id', [email])).rows[0].id;
  await db.query('insert into public.profiles(id,name,role,plan,started_on,ai_consent) values ($1,$2,$3,$4,current_date - $5::int,$6)', [id, name, role, extra.plan ?? 'premium', extra.days ?? 0, extra.ai ?? false]);
  return id;
}
