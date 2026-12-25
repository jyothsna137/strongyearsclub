import test from 'node:test'; import assert from 'node:assert/strict'; import { createHmac } from 'node:crypto';
import { sign, signatureOk, linkBody, keysAllowed, readEvent } from '../supabase/functions/_shared/razorpay.ts';

// Shaped like Razorpay's documented payment_link.paid payload; ids are made up.
const paid = { entity: 'event', event: 'payment_link.paid', contains: ['payment_link', 'order', 'payment'], payload: {
  payment_link: { entity: { id: 'plink_TEST123', reference_id: 'syc_7', amount: 250000, amount_paid: 250000, status: 'paid' } },
  payment: { entity: { id: 'pay_TEST456', amount: 250000, status: 'captured' } }, order: { entity: { id: 'order_TEST789' } } } };
const raw = JSON.stringify(paid), secret = 'test-webhook-secret';

test('the signature is HMAC SHA-256 of the raw body, in hex, like Razorpay sends it', async () => {
  assert.equal(await sign(raw, secret), createHmac('sha256', secret).update(raw).digest('hex'));
});
test('only a correct signature is accepted', async () => {
  const good = createHmac('sha256', secret).update(raw).digest('hex');
  assert.equal(await signatureOk(raw, good, secret), true);
  assert.equal(await signatureOk(raw, good, 'another-secret'), false);
  assert.equal(await signatureOk(raw.replace('250000', '1'), good, secret), false);   // a changed body
  assert.equal(await signatureOk(raw, good.slice(1), secret), false); assert.equal(await signatureOk(raw, 'x'.repeat(64), secret), false);
  assert.equal(await signatureOk(raw, null, secret), false); assert.equal(await signatureOk(raw, good, ''), false);
});
test('a payment link asks for whole paise in rupees, emails the member and never texts', () => {
  const b = linkBody({ reference: 'syc_7', paise: 250000, purpose: 'Premium, 12 weeks', name: 'Asha', email: 'asha@example.com', expiresAt: 2000000000 });
  assert.deepEqual([b.amount, b.currency, b.reference_id, b.notify.email, b.notify.sms, b.reminder_enable], [250000, 'INR', 'syc_7', true, false, true]);
  assert.throws(() => linkBody({ reference: 'syc_8', paise: 99, purpose: 'x', name: 'A', email: 'a@x.test', expiresAt: 1 }), /at least 1 rupee/);
  assert.throws(() => linkBody({ reference: 'x'.repeat(41), paise: 100, purpose: 'x', name: 'A', email: 'a@x.test', expiresAt: 1 }), /too long/);
});
test('test keys work; live keys only when deliberately allowed', () => {
  assert.equal(keysAllowed('rzp_test_abc', undefined), true); assert.equal(keysAllowed('rzp_live_abc', undefined), false);
  assert.equal(keysAllowed('rzp_live_abc', 'yes'), true); assert.equal(keysAllowed('something', 'yes'), false);
});
test('only payment link events are read, with the link, payment and amount', () => {
  assert.deepEqual(readEvent(paid), { event: 'payment_link.paid', link: 'plink_TEST123', payment: 'pay_TEST456', paise: 250000 });
  assert.deepEqual(readEvent({ event: 'payment_link.expired', payload: { payment_link: { entity: { id: 'plink_X' } } } }), { event: 'payment_link.expired', link: 'plink_X', payment: null, paise: null });
  assert.equal(readEvent({ event: 'payment.captured', payload: {} }), null); assert.equal(readEvent(null), null);
});
