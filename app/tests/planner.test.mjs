import test from 'node:test'; import assert from 'node:assert/strict'; import { readFileSync } from 'node:fs';
import { plan, finished, setsFor, TARGET, PENALTY } from '../src/app/planner.ts';
const week = (s = '') => [...'MTWTFSS'].map((_, i) => ({ B: 'busy', T: 'travel' })[s[i]] ?? 'free');   // e.g. '...B' = Thursday busy
const days = slots => slots.map(s => s && s.day);

test('a free week puts the workouts on Monday, Thursday and Saturday', () => assert.deepEqual(days(plan(week(), 0)), [0, 3, 5]));
test('marking Thursday busy moves its workout to a free day nearby', () => {
  const s = plan(week('...B'), 0); assert.notEqual(s[1].day, 3); assert.equal(s[1].kind, 'full'); assert.equal(Math.abs(s[1].day - 3), 1);
});
test('a travel day gets the 15-minute hotel version, but only when it beats the free days', () => {
  assert.deepEqual(plan(week('TTTTTTF'), 0).map(s => s.kind).sort(), ['full', 'hotel', 'hotel']);
  assert.ok(plan(week('T'), 0).every(s => s.day !== 0));
});
test('a busy day is used only when nothing else is left', () => {
  assert.ok(plan(week('BBBBBTT'), 0).every(s => s.day !== null));
  assert.deepEqual(plan(week('BBBBBTT'), 0).map(s => s.kind).sort(), ['hotel', 'hotel', 'short']);
  assert.ok(plan(week('BBB.BB.'), 0).filter(s => s.kind === 'short').length === 1);
});
test('a finished workout never moves, even if its day is marked busy later', () => {
  const s = plan(week('B'), 2, [0, null, null]); assert.deepEqual(s[0], { day: 0, kind: 'short', done: true }); assert.ok(s[1].day >= 2 && s[2].day >= 2);
});
test('nothing is planned in the past, and no day gets two workouts', () => {
  for (let today = 0; today < 7; today++) { const d = days(plan(week(), today)).filter(x => x !== null); assert.ok(d.every(x => x >= today)); assert.equal(new Set(d).size, d.length); }
});
test('late in the week, workouts that no longer fit are left out', () => assert.deepEqual(days(plan(week(), 6)), [6, null, null]));
test('finished workouts come from the logs', () => {
  assert.deepEqual(finished([{ day: 2, workout: 2 }, { day: 1, workout: 2 }, { day: 4, workout: 1 }], true), [4, 1, null]);
  assert.deepEqual(finished([{ day: 3, workout: 1 }, { day: 0, workout: 1 }, { day: 3, workout: 1 }], false), [0, 3, null]);
});
test('shorter versions and low energy show fewer sets', () => {
  assert.equal(setsFor(3, 'full', null), 3); assert.equal(setsFor(3, 'hotel', 5), 2); assert.equal(setsFor(3, 'short', 5), 1); assert.equal(setsFor(4, 'full', 2), 2); assert.equal(setsFor(1, 'full', 1), 1);
});
test('the website preview uses the same rules as the app', () => {
  const html = readFileSync(new URL('../../index.html', import.meta.url), 'utf8');
  const bases = html.match(/for\(const \[n,base\] of (\[\[.*?\]\])\)/)[1].match(/\d+/g).map(Number);
  const pen = html.match(/\{Free:([\d.]+),Travel:([\d.]+),Busy:([\d.]+)\}\[st\[d\]\]/).slice(1).map(Number);
  assert.deepEqual(bases, TARGET); assert.deepEqual(pen, [PENALTY.free, PENALTY.travel, PENALTY.busy]);
});
