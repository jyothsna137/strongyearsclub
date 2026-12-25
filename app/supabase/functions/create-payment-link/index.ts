import { admin, isCoach, json, preflight } from '../_shared/server.ts';
import { keysAllowed, linkBody } from '../_shared/razorpay.ts';

// The coach asks for a Razorpay payment link for one member. Razorpay emails it to them, and the coach can share it too.
Deno.serve(async req => {
  const pre = preflight(req); if (pre) return pre;
  if (!await isCoach(req)) return json({ error: 'Not allowed' }, 403);
  const keyId = Deno.env.get('RAZORPAY_KEY_ID') ?? '', keySecret = Deno.env.get('RAZORPAY_KEY_SECRET') ?? '';
  if (!keyId || !keySecret) return json({ error: 'Razorpay is not set up yet. See Payments in app/SETUP.md.' }, 500);
  if (!keysAllowed(keyId, Deno.env.get('RAZORPAY_ALLOW_LIVE'))) return json({ error: 'Live Razorpay keys are switched off. Use test keys, or follow Going live in app/SETUP.md.' }, 400);
  const { member, rupees, purpose, until } = await req.json().catch(() => ({}));
  const paise = Math.round(Number(rupees) * 100);
  if (typeof member !== 'string' || typeof purpose !== 'string' || !purpose.trim() || purpose.length > 120 || !/^\d{4}-\d{2}-\d{2}$/.test(String(until)) || !(paise >= 100)) return json({ error: 'Check the amount, what it is for and the date it covers until.' }, 400);
  const db = admin();
  const { data: p } = await db.from('profiles').select('name, role').eq('id', member).maybeSingle();
  const { data: u } = await db.auth.admin.getUserById(member);
  if (p?.role !== 'member' || !u?.user?.email) return json({ error: 'Choose a member first.' }, 400);
  const { data: row, error } = await db.from('payments').insert({ member_id: member, amount_paise: paise, purpose: purpose.trim(), covers_until: until, method: 'razorpay' }).select('id').single();
  if (error) return json({ error: 'The payment was not saved. Please try again.' }, 500);
  const r = await fetch('https://api.razorpay.com/v1/payment_links/', {
    method: 'POST', signal: AbortSignal.timeout(15_000),
    headers: { 'content-type': 'application/json', authorization: 'Basic ' + btoa(`${keyId}:${keySecret}`) },
    body: JSON.stringify(linkBody({ reference: `syc_${row.id}`, paise, purpose: purpose.trim(), name: p.name, email: u.user.email, expiresAt: Math.floor(Date.now() / 1000) + 14 * 86400 })),
  }).catch(() => null);
  const link = r?.ok ? await r.json() : null;
  if (!link?.id || !link?.short_url) { await db.from('payments').delete().eq('id', row.id); return json({ error: 'Razorpay did not make the link. Please try again in a minute.' }, 502); }
  await db.from('payments').update({ link_id: link.id, link_url: link.short_url }).eq('id', row.id);
  return json({ url: link.short_url });
});
