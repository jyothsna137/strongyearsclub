import test from 'node:test'; import assert from 'node:assert/strict';
import { draftWeek, prompt, toDraft, weekStart, worthWriting } from '../supabase/functions/_shared/weekly.ts';
const facts = { workout_days: 2, sets_done: 18, average_energy: 3.5, habit_days: { sleep: 4 }, days_logged: 5 };
const good = { win: 'You trained twice.', gap: 'Energy was a little low.', next_step: 'Put one workout before Tuesday.' };
const reply = (input, ok = true) => async () => ({ ok, status: ok ? 200 : 529, json: async () => ({ content: [{ type: 'tool_use', input }] }) });
test('sends numbers only and returns three lines', async () => {
  let sent; const out = await draftWeek(facts, { key: 'k', model: 'm', fetch: async (u, o) => { sent = JSON.parse(o.body); return reply(good)() } });
  assert.match(sent.messages[0].content, /Workout days: 2/); assert.match(prompt(facts), /slept 7 hours: 4 of 7/); assert.equal(out.split('\n').length, 3);
});
test('refuses incomplete, very long or medical text', () => { assert.throws(() => toDraft({ win: 'x' })); assert.throws(() => toDraft({ ...good, gap: 'a'.repeat(500) })); assert.throws(() => toDraft({ ...good, next_step: 'Cut calories.' }), /blocked/) });
test('reports when the AI service is down', () => assert.rejects(draftWeek(facts, { key: 'k', model: 'm', fetch: reply(good, false) }), /529/));
test('does not write about an empty week', () => assert.equal(worthWriting({ ...facts, workout_days: 0, days_logged: 0 }), false));
test('weeks start on Monday in India', () => { assert.equal(weekStart(new Date('2027-01-03T18:00:00Z')), '2026-12-28'); assert.equal(weekStart(new Date('2027-01-03T19:00:00Z')), '2027-01-04') });
