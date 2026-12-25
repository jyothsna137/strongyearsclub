// Razorpay, as https://razorpay.com/docs describes it: payment links made on the server with the key id and secret,
// and webhooks signed with HMAC SHA-256 of the raw body, hex, using the webhook secret (header X-Razorpay-Signature).
// Plain, tested functions here; the two server functions only do the calls.

const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');

export async function sign(raw: string, secret: string): Promise<string> {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return hex(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(raw)));
}
// Compares every character, so the time taken says nothing about how close a guess was.
export async function signatureOk(raw: string, signature: string | null, secret: string): Promise<boolean> {
  if (!signature || !secret) return false;
  const good = await sign(raw, secret); if (good.length !== signature.length) return false;
  let diff = 0; for (let i = 0; i < good.length; i++) diff |= good.charCodeAt(i) ^ signature.charCodeAt(i);
  return diff === 0;
}

export type LinkRequest = { reference: string; paise: number; purpose: string; name: string; email: string; expiresAt: number };
export function linkBody(r: LinkRequest) {
  if (!Number.isInteger(r.paise) || r.paise < 100) throw new Error('The amount must be at least 1 rupee.');
  if (r.reference.length > 40) throw new Error('Reference too long');
  return { amount: r.paise, currency: 'INR', description: r.purpose.slice(0, 2048), reference_id: r.reference, expire_by: r.expiresAt,
    customer: { name: r.name, email: r.email }, notify: { email: true, sms: false }, reminder_enable: true };
}
// Test keys only, until the owner deliberately allows live ones.
export const keysAllowed = (keyId: string, allowLive: string | undefined) => keyId.startsWith('rzp_test_') || (keyId.startsWith('rzp_live_') && allowLive === 'yes');

export type LinkEvent = { event: string; link: string; payment: string | null; paise: number | null };
// The parts of a payment link event the app uses. Anything else is ignored.
export function readEvent(body: unknown): LinkEvent | null {
  const b = body as { event?: string; payload?: { payment_link?: { entity?: { id?: string } }; payment?: { entity?: { id?: string; amount?: number } } } };
  const link = b?.payload?.payment_link?.entity?.id;
  if (typeof b?.event !== 'string' || !b.event.startsWith('payment_link.') || typeof link !== 'string') return null;
  const pay = b.payload?.payment?.entity;
  return { event: b.event, link, payment: typeof pay?.id === 'string' ? pay.id : null, paise: typeof pay?.amount === 'number' ? pay.amount : null };
}
