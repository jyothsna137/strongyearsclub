import { admin, isCoach, json, preflight } from '../_shared/server.ts';

// Creates the login for a paying member. There is no open sign-up.
Deno.serve(async req => {
  const pre = preflight(req); if (pre) return pre;
  if (!await isCoach(req)) return json({ error: 'Not allowed' }, 403);
  const { email, name, plan } = await req.json().catch(() => ({}));
  if (typeof email !== 'string' || !/^\S+@\S+\.\S+$/.test(email) || typeof name !== 'string' || !name.trim() || name.trim().length > 60 || !['basic', 'premium', 'pro'].includes(plan)) return json({ error: 'Check the name, email and plan' }, 400);
  const db = admin(), { data, error } = await db.auth.admin.createUser({ email: email.trim().toLowerCase(), email_confirm: true });
  if (error) return json({ error: error.code === 'email_exists' ? 'This email already has a login' : 'Could not create the login' }, 400);
  const { error: e } = await db.from('profiles').insert({ id: data.user.id, name: name.trim(), plan });
  if (e) { await db.auth.admin.deleteUser(data.user.id); return json({ error: 'Could not save the member' }, 500); }
  return json({ id: data.user.id });
});
