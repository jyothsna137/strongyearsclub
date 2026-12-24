// Weekly summary agent. It sees numbers only, and its output is always a draft for the coach.
export type Facts = { workout_days: number; sets_done: number; average_energy: number | null; habit_days: Record<string, number>; days_logged: number };
export type Options = { key: string; model: string; fetch?: typeof fetch };

export const SYSTEM = `You draft a short weekly note from a strength coach to a busy working professional.
Rules:
- Use only the numbers given. Never invent an event, a feeling or a result.
- Warm, plain and brief. No guilt, no exclamation marks, no emoji.
- Never mention weight, calories, body shape, illness, pain, medicine or diagnosis.
- Never change the training plan or a weight. Suggest one small habit or scheduling step.
- If the week was light, treat it as normal and make the next step easier.
The coach reads and edits this before it is sent.`;

const TOOL = {
  name: 'weekly_note', description: 'The three parts of the note, one sentence each.',
  input_schema: { type: 'object', additionalProperties: false, required: ['win', 'gap', 'next_step'], properties: { win: { type: 'string' }, gap: { type: 'string' }, next_step: { type: 'string' } } },
};
const LABEL: Record<string, string> = { sleep: 'slept 7 hours', steps: '8,000 steps', protein: 'protein in each meal', screens: 'screens off by 11' };

export const worthWriting = (f: Facts) => f.workout_days > 0 || f.days_logged > 0;

export function prompt(f: Facts): string {
  const habits = Object.entries(f.habit_days).map(([k, n]) => `${LABEL[k] ?? k}: ${n} of 7 days`).join('; ') || 'none logged';
  return `Workout days: ${f.workout_days} (plan: 3)\nSets finished: ${f.sets_done}\nAverage energy, 1 to 5: ${f.average_energy ?? 'not logged'}\nHabits: ${habits}\nDays with any log: ${f.days_logged} of 7`;
}

const BLOCKED = /\b(diagnos\w*|medicine|medication|tablet|calorie\w*|kcal|lose weight|weight loss|injur\w*|disease)\b/i;

export function toDraft(input: unknown): string {
  const o = input as Record<string, unknown>;
  const parts = ['win', 'gap', 'next_step'].map(k => { const v = o?.[k]; if (typeof v !== 'string' || !v.trim() || v.length > 400) throw new Error(`Bad ${k} from the model`); return v.trim(); });
  const text = `Win: ${parts[0]}\nGap: ${parts[1]}\nNext step: ${parts[2]}`;
  if (BLOCKED.test(text)) throw new Error('The draft touched a blocked topic');
  return text;
}

export async function draftWeek(facts: Facts, o: Options): Promise<string> {
  const r = await (o.fetch ?? fetch)('https://api.anthropic.com/v1/messages', {
    method: 'POST', signal: AbortSignal.timeout(30_000),
    headers: { 'content-type': 'application/json', 'x-api-key': o.key, 'anthropic-version': '2023-06-01' },
    body: JSON.stringify({ model: o.model, max_tokens: 400, system: SYSTEM, tools: [TOOL], tool_choice: { type: 'tool', name: TOOL.name }, messages: [{ role: 'user', content: prompt(facts) }] }),
  });
  if (!r.ok) throw new Error(`AI service answered ${r.status}`);
  const data = await r.json();
  return toDraft(data.content?.find((c: { type: string }) => c.type === 'tool_use')?.input);
}

// Monday of the current week in India, as YYYY-MM-DD.
export function weekStart(now = new Date()): string {
  const d = new Date(now.getTime() + 5.5 * 3600_000);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.toISOString().slice(0, 10);
}
