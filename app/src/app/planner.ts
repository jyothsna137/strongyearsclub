// Work week planner: plain rules, no AI. The website preview uses the same numbers (tests/planner.test.mjs checks).
// Days are 0-6, Monday first. Workouts are 1-3, returned as index 0-2.
export type State = 'free' | 'busy' | 'travel';
export type Kind = 'full' | 'hotel' | 'short';
export type Slot = { day: number; kind: Kind; done: boolean } | null;

export const TARGET = [0, 3, 5];                                            // Monday, Thursday, Saturday
export const PENALTY: Record<State, number> = { free: 0, travel: 2.5, busy: 9 };  // a busy day only when nothing else is left
const KIND: Record<State, Kind> = { free: 'full', travel: 'hotel', busy: 'short' };

// Places the three workouts. A finished workout never moves, and nothing is planned before today.
export function plan(week: State[], today: number, done: (number | null)[] = [null, null, null]): Slot[] {
  const taken = new Set(done.filter((d): d is number => d !== null));
  return TARGET.map((base, w) => {
    const d = done[w];
    if (d !== null && d !== undefined) return { day: d, kind: KIND[week[d]], done: true };
    const cost = (x: number) => Math.abs(x - base) + PENALTY[week[x]];
    const best = [0, 1, 2, 3, 4, 5, 6].filter(x => x >= today && !taken.has(x)).sort((a, b) => cost(a) - cost(b))[0];
    if (best === undefined) return null;
    taken.add(best); return { day: best, kind: KIND[week[best]], done: false };
  });
}

// The day each workout was finished this week, from logged sets. If the coach has not split the exercises
// into workouts 1-3, every workout is the same, so training days count as workout 1, 2 and 3 in order.
export function finished(logs: { day: number; workout: number }[], split: boolean): (number | null)[] {
  const out: (number | null)[] = [null, null, null];
  if (split) { for (const l of logs) if (l.workout >= 1 && l.workout <= 3) out[l.workout - 1] = Math.min(out[l.workout - 1] ?? 7, l.day); }
  else [...new Set(logs.map(l => l.day))].sort((a, b) => a - b).slice(0, 3).forEach((d, i) => out[i] = d);
  return out;
}

// Sets to show: hotel version 2, 10-minute version 1, and at most 2 on a low-energy day (1 or 2 of 5).
export const setsFor = (sets: number, kind: Kind, energy: number | null) =>
  Math.min(sets, kind === 'short' ? 1 : kind === 'hotel' ? 2 : sets, energy !== null && energy <= 2 ? 2 : sets);
