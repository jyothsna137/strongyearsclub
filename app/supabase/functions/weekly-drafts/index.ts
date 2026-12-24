import { admin, isCoach, isSchedule, json, preflight } from '../_shared/server.ts';
import { draftWeek, weekStart, worthWriting, type Facts } from '../_shared/weekly.ts';

Deno.serve(async req => {
  const pre = preflight(req); if (pre) return pre;
  if (!isSchedule(req) && !await isCoach(req)) return json({ error: 'Not allowed' }, 403);
  const key = Deno.env.get('ANTHROPIC_API_KEY'); if (!key) return json({ error: 'ANTHROPIC_API_KEY is not set' }, 500);
  const model = Deno.env.get('AI_MODEL') ?? 'claude-haiku-5-5', db = admin(), week = weekStart();

  const { data: members, error } = await db.from('profiles').select('id').eq('role', 'member').eq('status', 'active').eq('ai_consent', true).neq('plan', 'basic').limit(100);
  if (error) return json({ error: 'Could not read members' }, 500);
  const { data: done } = await db.from('ai_drafts').select('member_id').eq('kind', 'weekly').eq('week_start', week);
  const { data: alarms } = await db.from('pain_reports').select('member_id').eq('area', 'warning').is('closed_at', null);
  const skip = new Set([...(done ?? []), ...(alarms ?? [])].map(x => x.member_id));

  let made = 0, skipped = skip.size, failed = 0;
  for (const m of members) {
    if (skip.has(m.id)) continue;
    try {
      const { data: facts, error } = await db.rpc('week_facts', { member: m.id, from_day: week }); if (error) throw error;
      if (!worthWriting(facts as Facts)) { skipped++; continue; }
      const body = await draftWeek(facts as Facts, { key, model });
      const { error: e } = await db.from('ai_drafts').insert({ member_id: m.id, kind: 'weekly', week_start: week, body, model }); if (e) throw e;
      made++;
    } catch (e) { failed++; console.error('weekly draft failed', m.id, (e as Error).message); }
  }
  return json({ made, skipped, failed });
});
