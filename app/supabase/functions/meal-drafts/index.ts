import { admin, isCoach, isSchedule, json, preflight } from '../_shared/server.ts';
import { draftTip } from '../_shared/food.ts';
import { weekStart } from '../_shared/weekly.ts';

// Drafts one food tip per new meal, for members who allow AI. The coach approves each one before the member sees it.
Deno.serve(async req => {
  const pre = preflight(req); if (pre) return pre;
  if (!isSchedule(req) && !await isCoach(req)) return json({ error: 'Not allowed' }, 403);
  const key = Deno.env.get('ANTHROPIC_API_KEY'); if (!key) return json({ error: 'ANTHROPIC_API_KEY is not set' }, 500);
  const model = Deno.env.get('AI_MODEL') ?? 'claude-haiku-5-5', db = admin(), since = new Date(Date.now() - 2 * 864e5).toISOString().slice(0, 10);
  const { data: meals, error } = await db.rpc('meals_for_ai', { since });   // already capped at 200 a run
  if (error) return json({ error: 'Could not read meals' }, 500);
  let made = 0, failed = 0;
  for (const m of meals ?? []) {
    try {
      const body = await draftTip(m.slot, m.body, { key, model });
      const { error: e } = await db.from('ai_drafts').insert({ member_id: m.member_id, kind: 'meal', meal_id: m.meal_id, week_start: weekStart(), body, model }); if (e) throw e;
      made++;
    } catch (e) { failed++; console.error('meal tip failed', m.meal_id, (e as Error).message); }
  }
  return json({ made, skipped: 0, failed });
});
