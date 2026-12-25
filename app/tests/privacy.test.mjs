import test from 'node:test'; import assert from 'node:assert/strict';
import { makeDb, as, person } from '../demo/db.mjs';
const db = await makeDb();
const a = await person(db, 'a@x.test', 'A', 'member', { ai: true }), b = await person(db, 'b@x.test', 'B'), c = await person(db, 'c@x.test', 'Coach', 'coach'), quiet = await person(db, 'q@x.test', 'Q', 'member', { days: 9 });
const A = { sub: a, aal: 'aal1' }, B = { sub: b, aal: 'aal1' }, C1 = { sub: c, aal: 'aal1' }, C = { sub: c, aal: 'aal2' };
const q = (who, sql, p) => as(db, who, t => t.query(sql, p)).then(r => r.rows), denied = (who, sql, p) => assert.rejects(q(who, sql, p), /permission denied|row-level security|not allowed/);
const item = (await q(C, `insert into plan_items(member_id,name,sets,reps) values ($1,'Squat',3,'10') returning id`, [a]))[0].id;
await q(A, `insert into workout_logs values ($1,current_date,$2,3)`, [a, item]);
await q(A, `insert into day_logs values ($1,current_date,4,'{sleep}')`, [a]);
await q(A, `insert into pain_reports(member_id,area) values ($1,'knee')`, [a]);
await q(C, `insert into coach_notes(member_id,body) values ($1,'private')`, [a]);
await q({ role: 'service_role' }, `insert into ai_drafts(member_id,kind,week_start,body) values ($1,'weekly',current_date,'Draft text')`, [a]);
await q(A, `insert into week_days values ($1,current_date,'travel')`, [a]);
const tables = ['profiles', 'plan_items', 'workout_logs', 'day_logs', 'pain_reports', 'coach_notes', 'ai_drafts', 'messages', 'consents', 'week_days'];

test('a visitor who is not signed in reads nothing', async () => { for (const t of tables) await denied(null, `select * from ${t}`) });
test('a member cannot read another member', async () => { for (const t of tables) { const rows = await q(B, `select * from ${t}`); assert.ok(rows.every(r => (r.member_id ?? r.id) === b), t) } });
test('a member never sees coach notes or AI drafts about them', async () => { assert.equal((await q(A, 'select * from coach_notes')).length, 0); assert.equal((await q(A, 'select * from ai_drafts')).length, 0) });
test('a member cannot write for someone else', async () => {
  await denied(B, `insert into day_logs values ($1,current_date-1,3,'{}')`, [a]);
  await denied(B, `insert into workout_logs values ($1,current_date,$2,3)`, [b, item]);
  await denied(B, `insert into pain_reports(member_id,area) values ($1,'back')`, [a]);
  await denied(B, `insert into messages(member_id,body) values ($1,'hi')`, [b]);
});
test('a member cannot change their role, plan or exercises', async () => {
  await denied(A, `update profiles set role='coach' where id=$1`, [a]);
  await q(A, `update profiles set plan='pro' where id=$1`, [a]); assert.equal((await q(A, 'select plan from profiles'))[0].plan, 'premium');
  await denied(A, `insert into plan_items(member_id,name,sets,reps) values ($1,'x',1,'1')`, [a]);
  await denied(A, 'insert into profiles(id,name) values (gen_random_uuid(),$1)', ['x']);
});
test('a coach without the second sign-in step gets no coach access', async () => {
  assert.equal((await q(C1, 'select * from profiles')).length, 1); await denied(C1, 'select * from coach_today()'); await denied(C1, 'select review_draft(1,true)');
});
test('even a full coach cannot promote someone from the app', () => denied(C, `update profiles set role='coach' where id=$1`, [b]));
test('members cannot use coach functions or the agent data function', async () => { for (const f of ['coach_today()', 'review_draft(1,true)', 'close_pain(1)', `week_facts('${b}',current_date)`]) await denied(A, `select ${f}`) });
test('the coach list shows pain, quiet members and drafts in order', async () => {
  const r = await q(C, 'select * from coach_today()'); assert.deepEqual(r.map(x => x.kind), ['pain', 'quiet', 'draft']); assert.equal(r[1].member_id, quiet); assert.equal(r[1].detail, '9');
});
test('a draft reaches the member only after approval, with the edited text, and only once', async () => {
  assert.equal((await q(A, 'select * from messages')).length, 0);
  await q(C, `select review_draft(1,true,'Edited by coach')`);
  assert.equal((await q(A, 'select body from messages'))[0].body, 'Edited by coach');
  await assert.rejects(q(C, 'select review_draft(1,true)'), /already reviewed/);
});
test('turning AI off is recorded and withdraws waiting drafts', async () => {
  await q({ role: 'service_role' }, `insert into ai_drafts(member_id,kind,week_start,body) values ($1,'weekly',current_date-7,'Old')`, [a]);
  await q(A, 'select set_ai_consent(false)');
  assert.equal((await q(A, 'select ai_consent from profiles'))[0].ai_consent, false); assert.equal((await q(A, 'select * from consents')).length, 1);
  assert.equal((await q(C, `select * from ai_drafts where status='pending'`)).length, 0);
});
test('the agent sees numbers only, never a name', async () => {
  const f = (await q({ role: 'service_role' }, 'select week_facts($1,current_date) f', [a]))[0].f;
  assert.deepEqual(Object.keys(f).sort(), ['average_energy', 'days_logged', 'habit_days', 'sets_done', 'workout_days']); assert.equal(f.sets_done, 3);
});
test('only the member plans their own week, and only a full coach can see it', async () => {
  await denied(B, `insert into week_days values ($1,current_date+1,'busy')`, [a]);
  await q(B, `update week_days set state='free' where member_id=$1`, [a]); assert.equal((await q(A, 'select state from week_days'))[0].state, 'travel');
  assert.equal((await q(C1, 'select * from week_days')).length, 0); await denied(C1, `insert into week_days values ($1,current_date+1,'busy')`, [a]);
  assert.equal((await q(C, 'select * from week_days where member_id=$1', [a])).length, 1);
  await denied(C, `insert into week_days values ($1,current_date+1,'busy')`, [a]);
});
test('a member cannot move exercises between workouts', async () => {
  await q(A, `update plan_items set workout=2 where id=$1`, [item]).catch(() => {}); assert.equal((await q(A, 'select workout from plan_items'))[0].workout, 1);
});
test('a paused member can still read but not log', async () => {
  await q(C, `update profiles set status='paused' where id=$1`, [b]); await denied(B, `insert into day_logs values ($1,current_date,3,'{}')`, [b]); assert.equal((await q(B, 'select * from profiles')).length, 1);
  await denied(B, `insert into week_days values ($1,current_date,'busy')`, [b]);
});
