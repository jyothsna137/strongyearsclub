import { admin, isCoach, json, preflight } from '../_shared/server.ts';

// Deletes a member's login and, through the database's cascades, every row linked to them.
// Only a coach with the second sign-in step, and only after the member asked for it in the app.
Deno.serve(async req => {
  const pre = preflight(req); if (pre) return pre;
  if (!await isCoach(req)) return json({ error: 'Not allowed' }, 403);
  const { member } = await req.json().catch(() => ({}));
  if (typeof member !== 'string' || !/^[0-9a-f-]{36}$/i.test(member)) return json({ error: 'Choose a member first.' }, 400);
  const db = admin();
  const { data: p } = await db.from('profiles').select('role').eq('id', member).maybeSingle();
  if (p?.role !== 'member') return json({ error: 'Only member accounts can be deleted here.' }, 400);
  const { data: asked } = await db.from('data_requests').select('id').eq('member_id', member).eq('kind', 'delete').maybeSingle();
  if (!asked) return json({ error: 'This member has not asked for deletion. Ask them to do it under My account.' }, 400);
  const { error } = await db.auth.admin.deleteUser(member);
  if (error) return json({ error: 'The deletion did not finish. Please try again.' }, 500);
  return json({ deleted: true });
});
