import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2';
const pick = (name: string, legacy: string) => { const v = Deno.env.get(name); return v ? JSON.parse(v).default as string : Deno.env.get(legacy)!; };
const url = Deno.env.get('SUPABASE_URL')!, secret = pick('SUPABASE_SECRET_KEYS', 'SUPABASE_SERVICE_ROLE_KEY'), publishable = pick('SUPABASE_PUBLISHABLE_KEYS', 'SUPABASE_ANON_KEY');
export const admin = (): SupabaseClient => createClient(url, secret, { auth: { persistSession: false } });
const headers = { 'Access-Control-Allow-Origin': Deno.env.get('APP_ORIGIN') ?? 'http://localhost:4200', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Vary': 'Origin' };
export const json = (body: unknown, status = 200) => Response.json(body, { status, headers });
export const preflight = (req: Request) => req.method === 'OPTIONS' ? new Response(null, { headers }) : null;
export const isSchedule = (req: Request) => req.headers.get('apikey') === secret;
// The database itself decides: coach_today() refuses anyone without the coach role and the second sign-in step.
export async function isCoach(req: Request) {
  const token = req.headers.get('Authorization'); if (!token) return false;
  const { error } = await createClient(url, publishable, { global: { headers: { Authorization: token } }, auth: { persistSession: false } }).rpc('coach_today');
  return !error;
}
