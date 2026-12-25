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
await q(A, 'select ask_deletion()');
const tables = ['profiles', 'plan_items', 'workout_logs', 'day_logs', 'pain_reports', 'coach_notes', 'ai_drafts', 'messages', 'consents', 'week_days', 'data_requests'];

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
test('the coach list shows pain, deletion requests, quiet members and drafts in order', async () => {
  const r = await q(C, 'select * from coach_today()'); assert.deepEqual(r.map(x => x.kind), ['pain', 'delete', 'quiet', 'draft']); assert.equal(r[2].member_id, quiet); assert.equal(r[2].detail, '9');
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
test('only a full coach can ask for a check-in', async () => {
  for (const who of [null, A, C1]) await denied(who, 'select draft_quiet($1)', [quiet]);
});
test('a check-in uses the fixed wording, waits for the coach, and is written once a week', async () => {
  const id = (await q(C, 'select draft_quiet($1) id', [quiet]))[0].id;
  const d = (await q(C, 'select * from ai_drafts where id=$1', [id]))[0];
  assert.equal(d.kind, 'quiet'); assert.equal(d.model, 'template'); assert.equal(d.status, 'pending'); assert.match(d.body, /^Hi Q, just checking in\./);
  const Q = { sub: quiet, aal: 'aal1' }; assert.equal((await q(Q, 'select * from messages')).length, 0); assert.equal((await q(Q, 'select * from ai_drafts')).length, 0);
  await assert.rejects(q(C, 'select draft_quiet($1)', [quiet]), /already written this week/);
  assert.deepEqual((await q(C, 'select * from coach_today()')).filter(x => x.member_id === quiet).map(x => x.kind), ['quiet', 'draft']);
});
test('a long quiet spell gets the gentle restart wording, and no wording counts days or blames', async () => {
  const long = await person(db, 'l@x.test', 'Lee Ann', 'member', { days: 12 });
  const id = (await q(C, 'select draft_quiet($1) id', [long]))[0].id;
  assert.match((await q(C, 'select body from ai_drafts where id=$1', [id]))[0].body, /^Hi Lee, your plan is still here/);
  for (const n of [4, 9, 10, 30]) { const t = (await q(C, `select private.quiet_text('Asha',$1) t`, [n]))[0].t; assert.ok(!t.includes(String(n)) || n === 10 && /10-minute/.test(t)); assert.doesNotMatch(t, /miss|behind|should|fail|lazy|!/i); }
});
test('no check-in for a warning sign or someone who is not active', async () => {
  const w = await person(db, 'w@x.test', 'W', 'member', { days: 6 });
  await q({ sub: w, aal: 'aal1' }, `insert into pain_reports(member_id,area) values ($1,'warning')`, [w]);
  await assert.rejects(q(C, 'select draft_quiet($1)', [w]), /warning sign\. Call them/);
  await assert.rejects(q(C, 'select draft_quiet($1)', [b]), /not active/);
  await assert.rejects(q(C, 'select draft_quiet($1)', [c]), /not active/);
});
test('turning AI off keeps template check-ins, because they are not AI', async () => {
  const t = await person(db, 't@x.test', 'T', 'member', { days: 5, ai: true });
  const id = (await q(C, 'select draft_quiet($1) id', [t]))[0].id;
  await q({ sub: t, aal: 'aal1' }, 'select set_ai_consent(false)');
  assert.equal((await q(C, 'select status from ai_drafts where id=$1', [id]))[0].status, 'pending');
});
test('deletion requests: only through the app functions, only for yourself, and a coach needs the second step', async () => {
  for (const sql of [`insert into data_requests(member_id) values ('${b}')`, `update data_requests set kind='delete'`, 'delete from data_requests']) { await denied(A, sql); await denied(B, sql); await denied(C, sql); }
  await denied(null, 'select ask_deletion()'); await denied(null, 'select my_data()');
  assert.equal((await q(C1, 'select * from data_requests')).length, 0); assert.equal((await q(B, 'select * from data_requests')).length, 0);
  await q(B, 'select cancel_deletion()'); assert.equal((await q(C, 'select * from data_requests where member_id=$1', [a])).length, 1);
  await denied(C, 'select ask_deletion()');
});
test('the coach sees a deletion request on Today, and the member can take it back', async () => {
  assert.ok((await q(C, 'select * from coach_today()')).some(x => x.kind === 'delete' && x.member_id === a));
  await q(A, 'select cancel_deletion()'); assert.equal((await q(A, 'select * from data_requests')).length, 0);
  await q(A, 'select ask_deletion()'); await q(A, 'select ask_deletion()'); assert.equal((await q(A, 'select * from data_requests')).length, 1);
});
test("a member's data copy has their own data only, never coach notes, drafts or anyone else", async () => {
  const d = (await q(A, 'select my_data() d'))[0].d, text = JSON.stringify(d);
  assert.equal(d.profile.id, a); assert.equal(d.exercises.length, 1); assert.equal(d.workouts.length, 1); assert.ok(d.days.length >= 1); assert.equal(d.requests.length, 1);
  assert.ok(!text.includes('private')); assert.ok(!text.includes('Draft text')); assert.ok(!text.includes(b)); assert.ok(!text.includes(c));
  assert.equal((await q(B, 'select my_data() d'))[0].d.profile.id, b);
});
test('deleting the login removes every row linked to the member', async () => {
  const gone = await person(db, 'g@x.test', 'G', 'member', { days: 6, ai: true }), G = { sub: gone, aal: 'aal1' };
  const it = (await q(C, `insert into plan_items(member_id,name,sets,reps) values ($1,'Row',3,'10') returning id`, [gone]))[0].id;
  await q(G, 'insert into workout_logs values ($1,current_date,$2,3)', [gone, it]); await q(G, `insert into day_logs values ($1,current_date,3,'{}')`, [gone]);
  await q(G, `insert into week_days values ($1,current_date,'busy')`, [gone]); await q(G, `insert into pain_reports(member_id,area) values ($1,'back')`, [gone]);
  await q(G, 'select set_ai_consent(true)'); await q(C, `insert into coach_notes(member_id,body) values ($1,'n')`, [gone]); await q(C, `insert into messages(member_id,body) values ($1,'hi')`, [gone]);
  await q(C, 'select draft_quiet($1)', [gone]); await q(G, 'select ask_deletion()');
  await db.query('delete from auth.users where id = $1', [gone]);   // what the delete-member function does
  for (const t of tables) { const col = t === 'profiles' ? 'id' : 'member_id'; assert.equal((await db.query(`select count(*)::int n from public.${t} where ${col} = $1`, [gone])).rows[0].n, 0, t); }
});
test('videos: each member sees only what their plan includes, and nobody else sees any', async () => {
  const basic = await person(db, 'basic@x.test', 'Bas', 'member', { plan: 'basic' }), left = await person(db, 'left@x.test', 'Lef', 'member', { plan: 'pro' });
  await db.query(`update profiles set status='left' where id=$1`, [left]);
  const Bas = { sub: basic, aal: 'aal1' }, Lef = { sub: left, aal: 'aal1' };
  await q(C, `insert into videos(title,path,min_plan) values ('Goblet squat','goblet-squat.mp4','basic'),('Cable row','cable-row.mp4','premium')`);
  await q(C, `insert into storage.objects(bucket_id,name) values ('videos','goblet-squat.mp4'),('videos','cable-row.mp4')`);
  const files = async who => (await q(who, `select name from storage.objects where bucket_id='videos' order by name`)).map(r => r.name);
  assert.deepEqual(await files(Bas), ['goblet-squat.mp4']); assert.deepEqual((await q(Bas, 'select path from videos')).map(r => r.path), ['goblet-squat.mp4']);
  assert.deepEqual(await files(A), ['cable-row.mp4', 'goblet-squat.mp4']); assert.equal((await q(A, 'select * from videos')).length, 2);
  for (const who of [Lef, C1]) { assert.deepEqual(await files(who), []); assert.equal((await q(who, 'select * from videos')).length, 0); }
  await denied(null, 'select * from videos'); assert.deepEqual(await files(null), []);
});
test('videos: only a full coach adds, changes or removes them', async () => {
  for (const who of [null, A, C1]) {
    await denied(who, `insert into videos(title,path) values ('x','x.mp4')`);
    await denied(who, `insert into storage.objects(bucket_id,name) values ('videos','x.mp4')`);
  }
  await q(A, `update videos set min_plan='basic'`); await q(A, 'delete from videos'); await q(A, `delete from storage.objects where bucket_id='videos'`);
  assert.equal((await q(C, 'select * from videos')).length, 2); assert.equal((await q(C, `select * from storage.objects where bucket_id='videos'`)).length, 2);
  await assert.rejects(q(C, `insert into videos(title,path) values ('Bad','../secret.mp4')`), /check constraint/);
});
test('videos: an exercise can point to a video, and removing the video keeps the exercise', async () => {
  const v = (await q(C, `select id from videos where path='goblet-squat.mp4'`))[0].id;
  await q(C, 'update plan_items set video_id=$1 where id=$2', [v, item]);
  await q(A, 'update plan_items set video_id=null where id=$1', [item]); assert.equal((await q(A, 'select video_id from plan_items where id=$1', [item]))[0].video_id, v);
  await q(C, 'delete from videos where id=$1', [v]); assert.equal((await q(A, 'select video_id from plan_items where id=$1', [item]))[0].video_id, null);
});
