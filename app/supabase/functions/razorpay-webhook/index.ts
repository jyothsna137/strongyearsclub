import { admin, json } from '../_shared/server.ts';
import { readEvent, signatureOk } from '../_shared/razorpay.ts';

// Razorpay calls this when a payment link is paid, cancelled or expires. Nothing is trusted until the signature checks out.
Deno.serve(async req => {
  if (req.method !== 'POST') return json({ error: 'Not found' }, 404);
  const raw = await req.text();   // the exact bytes Razorpay signed, before any parsing
  if (!await signatureOk(raw, req.headers.get('x-razorpay-signature'), Deno.env.get('RAZORPAY_WEBHOOK_SECRET') ?? '')) return json({ error: 'Bad signature' }, 400);
  const id = req.headers.get('x-razorpay-event-id'), e = readEvent(JSON.parse(raw));
  if (!id || !e) return json({ ok: true, ignored: true });
  const { data, error } = await admin().rpc('record_razorpay', { event: id, what: e.event, link: e.link, payment: e.payment, paise: e.paise });
  if (error) { console.error('webhook not recorded', error.message); return json({ error: 'Try again' }, 500); }   // Razorpay retries
  return json({ ok: true, result: data });
});
