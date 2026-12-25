// npm run demo: the real app and the real database rules, with sample people and no accounts.
// Only for trying things on your own computer. Login code is always 123456, and all data disappears when you stop it.
import { createServer } from 'node:http'; import { readFile } from 'node:fs/promises'; import { extname, join, normalize } from 'node:path';
import { makeDb, as, person } from './db.mjs'; import { weekStart } from '../supabase/functions/_shared/weekly.ts';
const PORT = +(process.env.PORT ?? 4300), ORIGIN = `http://localhost:${PORT}`, ROOT = new URL('../dist/syc-app/browser/', import.meta.url).pathname;
const db = await makeDb(), factors = new Map();
const asha = await person(db, 'asha@example.com', 'Asha', 'member', { days: 30, ai: true }), karan = await person(db, 'karan@example.com', 'Karan', 'member', { days: 20 }); await person(db, 'coach@example.com', 'Coach', 'coach');
for (const [m, n, s, r, k] of [[asha, 'Goblet squat', 3, '10', 16], [asha, 'Incline push-up', 3, '8', null], [asha, 'One-arm row', 3, '10', 12], [karan, 'Bodyweight squat', 3, '12', null]]) await db.query('insert into plan_items(member_id,name,sets,reps,kg) values ($1,$2,$3,$4,$5)', [m, n, s, r, k]);
for (const d of [1, 3, 8, 10, 12, 16, 22]) await db.query('insert into workout_logs select $1, current_date - $2::int, id, 3 from plan_items where member_id=$1', [asha, d]);
await db.query(`insert into workout_logs select $1, current_date - 6, id, 3 from plan_items where member_id=$1`, [karan]);
await db.query(`insert into sessions(kind,title,starts_at,minutes,capacity,min_plan) values ('group','Weekend strength class',date_trunc('day',now()) + interval '2 days 1 hour 30 minutes',45,6,'premium')`);
await db.query(`insert into session_links select id,'https://meet.example.com/demo' from sessions`);

const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url');
const user = u => ({ id: u.id, email: u.email, aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: {}, created_at: '2027-01-01T00:00:00Z', factors: factors.has(u.id) ? [factors.get(u.id)] : [] });
const session = (u, aal) => { const exp = Math.floor(Date.now() / 1000) + 3600; return { access_token: `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: u.id, email: u.email, role: 'authenticated', aal, amr: [{ method: 'otp', timestamp: exp - 3600 }], exp })}.demo`, token_type: 'bearer', expires_in: 3600, expires_at: exp, refresh_token: 'demo', user: user(u) }; };
const claims = req => { try { const c = JSON.parse(Buffer.from(req.headers.authorization.split('.')[1], 'base64url')); return c.sub ? c : null } catch { return null } };
const find = async (k, v) => (await db.query(`select id,email from auth.users where ${k}=$1`, [v])).rows[0];
const id = s => { if (!/^[a-z_]+$/.test(s)) throw new Error('bad name'); return `"${s}"` };

async function rest(req, url, body) {
  const [, , , table, fn] = url.pathname.split('/'), p = [], me = claims(req), val = v => (p.push(v), `$${p.length}`);
  if (table === 'rpc') { const a = Object.entries(body ?? {}), r = await as(db, me, t => t.query(`select * from ${id(fn)}(${a.map(([k, v]) => `${id(k)} => ${val(v)}`).join(',')})`, p));
    return r.fields.length === 1 && r.fields[0].name === fn ? r.rows[0]?.[fn] ?? null : r.rows; }   // like the real API: one value comes back as itself
  const where = []; let order = '', cols = '*', limit = '';
  for (const [k, v] of url.searchParams) {
    if (k === 'select') cols = v === '*' ? '*' : v.split(',').map(id).join(','); else if (k === 'order') order = ' order by ' + v.split(',').map(o => { const [c, d] = o.split('.'); return id(c) + (d === 'desc' ? ' desc' : '') }).join(','); else if (k === 'limit') limit = ` limit ${+v}`;
    else if (k === 'columns' || k === 'on_conflict') continue; else { const [op, ...r] = v.split('.'), x = r.join('.'); where.push(op === 'is' ? `${id(k)} is null` : `${id(k)} ${{ eq: '=', gte: '>=', gt: '>', lte: '<=', lt: '<' }[op]} ${val(x)}`); }
  }
  const w = where.length ? ' where ' + where.join(' and ') : '';
  if (req.method === 'GET') return (await as(db, me, t => t.query(`select ${cols} from ${id(table)}${w}${order}${limit}`, p))).rows;
  if (req.method === 'PATCH') { const set = Object.entries(body).map(([k, v]) => `${id(k)}=${val(v)}`).join(','); await as(db, me, t => t.query(`update ${id(table)} set ${set}${w}`, p)); return null; }
  const e = Object.entries(body), keys = { workout_logs: ['member_id', 'day', 'item_id'], day_logs: ['member_id', 'day'], coach_notes: ['member_id'], week_days: ['member_id', 'day'] }[table], up = (req.headers.prefer ?? '').includes('merge-duplicates');
  await as(db, me, t => t.query(`insert into ${id(table)}(${e.map(([k]) => id(k))}) values (${e.map(([, v]) => val(v))})${up ? ` on conflict (${keys}) do update set ${e.filter(([k]) => !keys.includes(k)).map(([k]) => `${id(k)}=excluded.${id(k)}`)}` : ''}`, p)); return null;
}
async function auth(req, url, body) {
  const path = url.pathname.slice(9), me = claims(req);
  if (path === 'otp') return {};
  if (path === 'verify') { const u = await find('email', body.email); if (!u || body.token !== '123456') throw Object.assign(new Error('Token has expired or is invalid'), { status: 403 }); return session(u, 'aal1'); }
  if (path === 'logout') return null;
  const u = me && await find('id', me.sub); if (!u) throw Object.assign(new Error('Not signed in'), { status: 401 });
  if (path === 'user') return user(u); if (path.startsWith('token')) return session(u, me.aal);
  if (path === 'factors') { const f = { id: crypto.randomUUID(), factor_type: 'totp', friendly_name: 'Phone', status: 'unverified', created_at: '', updated_at: '' }; factors.set(u.id, f); return { id: f.id, type: 'totp', totp: { qr_code: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 9 9"><path d="M1 1h3v3H1zM5 1h3v3H5zM1 5h3v3H1zM6 6h1v1H6z"/></svg>', secret: 'DEMO', uri: '' } }; }
  if (path.endsWith('/challenge')) return { id: 'demo', type: 'totp', expires_at: Date.now() / 1000 + 300 };
  if (path.endsWith('/verify')) { if (body.code !== '123456') throw Object.assign(new Error('Invalid code'), { status: 422 }); factors.get(u.id).status = 'verified'; return session(u, 'aal2'); }
  throw Object.assign(new Error('Not in the demo'), { status: 404 });
}
async function fn(req, url, body) {
  await as(db, claims(req), t => t.query('select * from coach_today()'));   // same gate as the real functions
  if (url.pathname.endsWith('meal-drafts')) {   // a fixed sample tip instead of AI, through the same safe list of meals
    const rows = (await as(db, { role: 'service_role' }, t => t.query('select * from meals_for_ai(current_date - 2)'))).rows;
    for (const m of rows) await db.query(`insert into ai_drafts(member_id,kind,meal_id,week_start,body,model) values ($1,'meal',$2,$3,$4,'demo')`, [m.member_id, m.meal_id, weekStart(), 'Nice and simple. Adding a bowl of curd or some sprouts would give you more protein.']);
    return { made: rows.length, skipped: 0, failed: 0 };
  }
  if (url.pathname.endsWith('create-payment-link')) {   // pretend Razorpay: a link that opens the demo pay page below
    if (!(+body.rupees >= 1) || !body.purpose?.trim() || !/^\d{4}-\d{2}-\d{2}$/.test(body.until ?? '')) throw Object.assign(new Error('Check the amount, what it is for and the date it covers until.'), { status: 400 });
    const n = (await db.query(`insert into payments(member_id,amount_paise,purpose,covers_until,method) values ($1,$2,$3,$4,'razorpay') returning id`, [body.member, Math.round(body.rupees * 100), body.purpose.trim(), body.until])).rows[0].id;
    await db.query(`update payments set link_id = $1, link_url = $2 where id = $3`, [`plink_demo_${n}`, `https://rzp.io/i/demo${n}`, n]);
    return { url: `${ORIGIN}/demo-pay/plink_demo_${n}` };
  }
  if (url.pathname.endsWith('delete-member')) {   // same checks as the real function
    if (!(await db.query(`select 1 from profiles p join data_requests d on d.member_id = p.id where p.id = $1 and p.role = 'member'`, [body.member])).rows.length) throw Object.assign(new Error('This member has not asked for deletion. Ask them to do it under My account.'), { status: 400 });
    await db.query('delete from auth.users where id = $1', [body.member]); return { deleted: true };
  }
  if (url.pathname.endsWith('invite-member')) return { id: await person(db, body.email.toLowerCase(), body.name.trim(), 'member', { plan: body.plan }) };
  const week = weekStart(); let made = 0; for (const m of (await db.query(`select id from profiles where role='member' and status='active' and ai_consent and plan<>'basic' and not exists (select 1 from ai_drafts d where d.member_id=profiles.id and week_start=$1)`, [week])).rows) { await db.query(`insert into ai_drafts(member_id,kind,week_start,body,model) values ($1,'weekly',$2,$3,'demo')`, [m.id, week, 'Win: You made time to train this week.\nGap: Habits were logged on only a few days.\nNext step: Pick one habit for the days you have late calls.']); made++; }
  return { made, skipped: 0, failed: 0 };
}
// Storage, as far as the app uses it: upload, signed links that expire, playing a file, and removal. The same table rules decide.
const files = new Map(), links = new Map();
const multipart = (req, buf) => { const b = /boundary=(.+)$/.exec(req.headers['content-type'] ?? '')?.[1]; if (!b) return buf;
  const parts = []; let at = buf.indexOf(`--${b}`); while (at >= 0) { const next = buf.indexOf(`--${b}`, at + 1); if (next < 0) break; parts.push(buf.subarray(at + b.length + 4, next - 2)); at = next; }
  const file = parts.find(x => x.subarray(0, x.indexOf('\r\n\r\n')).toString().includes('name=""')) ?? parts.at(-1); return file.subarray(file.indexOf('\r\n\r\n') + 4); };
async function storage(req, url, res) {
  const raw = []; for await (const c of req) raw.push(c); const buf = Buffer.concat(raw), me = claims(req), out = (st, b) => { res.writeHead(st, { 'content-type': 'application/json' }); res.end(JSON.stringify(b)); };
  const parts = decodeURIComponent(url.pathname.slice('/storage/v1/object/'.length)).split('/'), sign = parts[0] === 'sign', bucket = sign ? parts[1] : parts[0], name = parts.slice(sign ? 2 : 1).join('/');
  if (sign && req.method === 'GET') { const l = links.get(url.searchParams.get('token')); if (!l || l.name !== name || l.until < Date.now() || !files.has(name)) return out(400, { error: 'InvalidJWT', message: 'This link has expired' });
    res.writeHead(200, { 'content-type': 'video/mp4', 'content-length': files.get(name).length }); return res.end(files.get(name)); }
  if (sign) { if (!(await as(db, me, t => t.query('select 1 from storage.objects where bucket_id = $1 and name = $2', [bucket, name]))).rows.length) return out(400, { statusCode: '404', error: 'not_found', message: 'Object not found' });
    const token = crypto.randomUUID(); links.set(token, { name, until: Date.now() + JSON.parse(buf).expiresIn * 1000 }); return out(200, { signedURL: `/object/sign/${bucket}/${name}?token=${token}` }); }
  if (req.method === 'POST') { await as(db, me, t => t.query('insert into storage.objects(bucket_id, name) values ($1, $2)', [bucket, name])); files.set(name, multipart(req, buf)); return out(200, { Key: `${bucket}/${name}`, Id: name }); }
  if (req.method === 'DELETE') { const r = await as(db, me, t => t.query('delete from storage.objects where bucket_id = $1 and name = any($2) returning name', [bucket, JSON.parse(buf).prefixes])); for (const x of r.rows) files.delete(x.name); return out(200, r.rows); }
  return out(404, { message: 'Not in the demo' });
}
const TYPE = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.woff': 'font/woff' };
createServer(async (req, res) => {
  const url = new URL(req.url, ORIGIN), send = (s, b) => { res.writeHead(s, { 'content-type': 'application/json' }); res.end(s === 204 ? undefined : JSON.stringify(b)); };
  try {
    if (url.pathname === '/config.js') { res.writeHead(200, { 'content-type': 'text/javascript' }); return res.end(`window.SYC={url:${JSON.stringify(ORIGIN)},key:"demo"}`); }
    if (url.pathname.startsWith('/storage/v1/object/')) return await storage(req, url, res);
    if (url.pathname.startsWith('/demo-pay/')) {   // what Razorpay's signed webhook does once the member pays, through the same database function
      const link = url.pathname.slice(10), p = (await db.query('select amount_paise from payments where link_id = $1', [link])).rows[0];
      const r = p ? (await as(db, { role: 'service_role' }, t => t.query('select record_razorpay($1, $2, $3, $4, $5) r', [crypto.randomUUID(), 'payment_link.paid', link, `pay_demo_${Date.now()}`, p.amount_paise]))).rows[0].r : 'unknown link';
      res.writeHead(200, { 'content-type': 'text/html' }); return res.end(`<!doctype html><meta name="viewport" content="width=device-width"><body style="font:18px sans-serif;padding:24px"><h1>Demo payment: ${r}</h1><p>No money moved. <a href="/">Back to the app</a></p>`);
    }
    const api = url.pathname.startsWith('/rest/v1/') ? rest : url.pathname.startsWith('/auth/v1/') ? auth : url.pathname.startsWith('/functions/v1/') ? fn : null;
    if (api) { let t = ''; for await (const c of req) t += c; const out = await api(req, url, t ? JSON.parse(t) : null); return out === null ? send(204) : send(200, out); }
    const file = join(ROOT, normalize(url.pathname === '/' ? 'index.html' : url.pathname)); if (!file.startsWith(ROOT)) return send(403, {});
    const data = await readFile(file); res.writeHead(200, { 'content-type': TYPE[extname(file)] ?? 'application/octet-stream' }); res.end(data);
  } catch (e) { send(e.status ?? (e.code === '42501' ? 403 : e.code === 'ENOENT' ? 404 : 400), { message: e.message, msg: e.message, error: e.message, code: e.code }); }
}).listen(PORT, '127.0.0.1', () => console.log(`Demo running at ${ORIGIN}\n  Member: asha@example.com   Coach: coach@example.com   Every code: 123456`));
