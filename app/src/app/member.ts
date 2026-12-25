import { Component, computed, signal } from '@angular/core'; import { DatePipe } from '@angular/common';
import { Page } from './base'; import { rupees, today, type Day, type Item, type Message, type Payment } from './api'; import { finished, plan, setsFor, type Kind, type State } from './planner';
const HABITS = [['sleep', 'Slept 7 hours'], ['steps', '8,000 steps'], ['protein', 'Protein in each meal'], ['screens', 'Screens off by 11']];
const NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const STATE: Record<State, string> = { free: 'Free', busy: 'Busy', travel: 'Travel' }, NEXT: Record<State, State> = { free: 'busy', busy: 'travel', travel: 'free' };

@Component({ selector: 'syc-today', imports: [DatePipe], template: `
<main>
  <div><h1>Hello, {{ api.me()!.name }}</h1><p class="s">{{ now | date: 'EEEE, d MMMM' }}, week {{ week }}</p></div>
  @if (paused) { <p class="stop">Your membership is paused, so logging is off. Message your coach when you're ready to start again.</p> }
  @if (pain().includes('warning')) { <p class="stop">Stop exercising and get medical help now. In India, call 112. Don't train again until a doctor and your coach say it's fine.</p> }
  <p class="err" role="alert">{{ error() }}</p>
  <section class="pan"><h2>Your week</h2><p class="s">Tap a day to mark it busy or travelling. Your three workouts move to fit.</p>
    <div class="wk">@for (d of days(); track d.i) { <button [class.now]="d.i === todayIdx" [disabled]="busy() || paused || !loaded() || d.i < todayIdx" [attr.aria-label]="d.label" (click)="cycle(d.i)"><b>{{ d.name }}</b><span>{{ d.state }}</span><small aria-hidden="true"><span class="lg">{{ d.work }}</span><span class="sh">{{ d.short }}</span></small></button> }</div>
    <p class="s" role="status">{{ summary() }}</p></section>
  <div class="g2">
    <section class="pan"><h2>{{ heading() }}</h2>
      @if (!loaded()) { <p>Loading…</p> }
      @else if (showing(); as w) {
        @if (w.kind === 'hotel') { <p class="s">Hotel version, about 15 minutes: 2 sets of each. Bodyweight or a band is fine.</p> }
        @if (w.kind === 'short') { <p class="s">10-minute version: 1 set of each.</p> }
        @if (low() && w.kind === 'full') { <p class="s">Low energy today, so 2 sets of each.</p> }
        @for (i of list(); track i.id) {
          <div class="li"><div><b>{{ i.name }}</b><br><span class="s">{{ i.sets }} sets of {{ i.reps }}@if (i.kg) {, {{ i.kg }} kg}</span>
              @if (i.video_id && clips()[i.video_id]) { <br><button class="watch" [disabled]="busy()" (click)="watch(i)">{{ open() === i.id ? 'Hide video' : 'Watch how' }}</button> }</div>
            @if (open() === i.id && link()) { <video controls playsinline autoplay muted [src]="link()" [attr.aria-label]="'How to do ' + i.name"></video> }
            <div class="sq">@for (n of range(shown(i)); track n) { <button [attr.aria-pressed]="(sets()[i.id] ?? 0) >= n" [attr.aria-label]="i.name + ', set ' + n" [disabled]="busy() || paused" (click)="tap(i, n)">{{ n }}</button> }</div></div>
        } @empty { <p>{{ items().length ? "Your coach hasn't added exercises for this workout yet." : "Your coach hasn't added your exercises yet." }}</p> }
      } @else { <p>No workout today. Rest, walk, or do a short one if you feel like it.</p><button [disabled]="paused || !items().length" (click)="anyway.set(true)">Do 10 minutes anyway</button> }
    </section>
    <div class="col">
      <section class="pan"><h2>Energy today</h2><div class="sq">@for (n of range(5); track n) { <button [attr.aria-pressed]="day().energy === n" [attr.aria-label]="'Energy ' + n + ' of 5'" [disabled]="busy()" (click)="energy(n)">{{ n }}</button> }</div><small>1 is drained, 5 is great. On a 1 or 2, your workout shows fewer sets.</small></section>
      <section class="pan"><h2>Habits</h2><div class="row">@for (h of habits; track h[0]) { <button [attr.aria-pressed]="day().habits.includes(h[0])" [disabled]="busy()" (click)="habit(h[0])">{{ h[1] }}</button> }</div></section>
      <section class="pan"><h2>Pain or stiffness</h2>
        @if (pain().length) { <p>Your coach has been told and will check it before your next workout.</p> } @else { <p class="s">Tap where it hurts. Your coach will see it.</p> }
        <div class="row">@for (a of ['back', 'knee', 'shoulder', 'neck', 'other']; track a) { <button class="cap" [attr.aria-pressed]="pain().includes(a)" [disabled]="busy() || pain().includes(a)" (click)="hurt(a)">{{ a }}</button> }</div>
        <button [disabled]="busy() || pain().includes('warning')" (click)="hurt('warning')">Chest pain, fainting or trouble breathing</button></section>
    </div>
  </div>
</main>` })
export class Today extends Page {
  readonly habits = HABITS; readonly now = new Date(); private readonly date = today(); readonly paused = this.api.me()!.status === 'paused';
  readonly week = Math.max(1, Math.floor((Date.now() - Date.parse(this.api.me()!.started_on)) / 6048e5) + 1);
  readonly todayIdx = (new Date().getDay() + 6) % 7; private readonly dates = [0, 1, 2, 3, 4, 5, 6].map(i => today(this.todayIdx - i));   // Monday first
  readonly items = signal<Item[]>([]); readonly sets = signal<Record<number, number>>({}); readonly day = signal<Day>({ energy: null, habits: [] }); readonly pain = signal<string[]>([]); readonly loaded = signal(false);
  readonly states = signal<Record<string, State>>({}); readonly logs = signal<{ day: string; item_id: number }[]>([]); readonly anyway = signal(false);
  readonly clips = signal<Record<number, string>>({}); readonly open = signal<number | null>(null); readonly link = signal('');

  private readonly split = computed(() => this.items().some(i => i.workout !== 1));
  readonly slots = computed(() => {
    const workout = new Map(this.items().map(i => [i.id, i.workout]));
    const logs = this.logs().filter(l => workout.has(l.item_id) && this.dates.includes(l.day)).map(l => ({ day: this.dates.indexOf(l.day), workout: workout.get(l.item_id)! }));
    return plan(this.dates.map(d => this.states()[d] ?? 'free'), this.todayIdx, finished(logs, this.split()));
  });
  watch(i: Item) { if (this.open() === i.id) { this.open.set(null); return; } void this.run(async () => { this.link.set(await this.api.videoLink(this.clips()[i.video_id!])); this.open.set(i.id); }); }
  readonly days = computed(() => this.dates.map((_, i) => {
    const w = this.slots().findIndex(s => s?.day === i), s = this.slots()[w], state = this.states()[this.dates[i]] ?? 'free';
    const work = !s ? '' : s.done ? 'Done' : s.kind === 'full' ? `Workout ${w + 1}` : s.kind === 'hotel' ? 'Hotel 15 min' : '10 min';
    const short = !s ? '' : s.done ? 'Done' : s.kind === 'full' ? `W${w + 1}` : s.kind === 'hotel' ? 'Hotel' : '10 min';
    return { i, name: NAMES[i].slice(0, 3), state: STATE[state], work, short, label: `${NAMES[i]}, ${STATE[state]}${work ? ', ' + work : ''}${i < this.todayIdx ? '' : '. Tap to change'}` };
  }));
  readonly summary = computed(() => {
    const s = this.slots().filter(x => x !== null), short = s.filter(x => x!.kind !== 'full').length, n = ['No', 'One', 'Two', 'Three'][s.length];
    return s.length < 3 ? `${n} workout${s.length === 1 ? '' : 's'} fit the rest of this week. That still counts.` : short ? `Still three workouts. ${short > 1 ? short + ' are' : 'One is'} shorter, because the week is full.` : 'Three full workouts this week.';
  });
  // Today's workout, or a 10-minute one if the member asks for it on a rest day.
  readonly showing = computed(() => {
    const w = this.slots().findIndex(s => s?.day === this.todayIdx);
    if (w >= 0) return { n: w + 1, kind: this.slots()[w]!.kind };
    if (!this.anyway()) return null;
    const next = this.slots().findIndex(s => !s?.done); return { n: next < 0 ? 1 : next + 1, kind: 'short' as Kind };
  });
  readonly heading = computed(() => { const w = this.showing(); return !this.loaded() ? 'Your workout' : !w ? 'Rest day' : this.split() ? `Workout ${w.n}` : 'Your workout'; });
  readonly list = computed(() => { const w = this.showing(); return !w ? [] : this.split() ? this.items().filter(i => i.workout === w.n) : this.items(); });
  readonly low = computed(() => (this.day().energy ?? 5) <= 2);
  shown = (i: Item) => setsFor(i.sets, this.showing()?.kind ?? 'full', this.day().energy);
  range = (n: number) => Array.from({ length: n }, (_, i) => i + 1);

  constructor() { super(); const id = this.api.me()!.id; void this.run(async () => {
    const [i, s, d, p, st, l, v] = await Promise.all([this.api.items(id), this.api.sets(this.date), this.api.day(this.date), this.api.openPain(id), this.api.weekStates(this.dates[0], this.dates[6]), this.api.weekLogs(this.dates[0]), this.api.videos()]);
    this.clips.set(Object.fromEntries(v.map(x => [x.id, x.path])));
    this.items.set(i); this.sets.set(s); this.day.set(d); this.pain.set(p); this.states.set(st); this.logs.set(l); this.loaded.set(true); }); }
  cycle(i: number) { const day = this.dates[i], next = NEXT[this.states()[day] ?? 'free']; void this.run(async () => { await this.api.saveState(day, next); this.states.update(s => ({ ...s, [day]: next })); }); }
  tap(i: Item, n: number) { const v = this.sets()[i.id] === n ? n - 1 : n; void this.run(async () => {
    await this.api.saveSets(this.date, i.id, v); this.sets.update(s => ({ ...s, [i.id]: v }));
    this.logs.update(l => [...l.filter(x => !(x.day === this.date && x.item_id === i.id)), ...(v > 0 ? [{ day: this.date, item_id: i.id }] : [])]); }); }
  energy(n: number) { this.save({ ...this.day(), energy: n }); }
  habit(h: string) { const d = this.day(); this.save({ ...d, habits: d.habits.includes(h) ? d.habits.filter(x => x !== h) : [...d.habits, h] }); }
  // The warning shows at once, even if saving fails or is slow.
  hurt(a: string) { if (a === 'warning') this.pain.update(p => [...p, a]); void this.run(async () => { await this.api.reportPain(a); if (a !== 'warning') this.pain.update(p => [...p, a]); }); }
  private save(d: Day) { void this.run(async () => { await this.api.saveDay(this.date, d); this.day.set(d); }); }
}

@Component({ selector: 'syc-progress', imports: [DatePipe], template: `
<main><h1>Your progress</h1><p class="err" role="alert">{{ error() }}</p>
  <section class="pan"><h2>{{ count() }} workout days in the last 4 weeks</h2>
    @for (w of weeks(); track w.label) { <div class="li"><div>{{ w.label }}</div><b>{{ w.n }} of 3</b></div> }</section>
  <section class="pan"><h2>From your coach</h2>@for (m of messages(); track m.id) { <div class="li"><div><p class="pre">{{ m.body }}</p><small>{{ m.created_at | date: 'd MMM' }}</small></div></div> } @empty { <p>Notes from your coach will appear here.</p> }</section>
</main>` })
export class Progress extends Page {
  readonly messages = signal<Message[]>([]); private readonly days = signal(new Set<string>()); readonly count = computed(() => this.days().size);
  readonly weeks = computed(() => [0, 1, 2, 3].map(w => ({ label: ['Last 7 days', '1 week before', '2 weeks before', '3 weeks before'][w], n: [0, 1, 2, 3, 4, 5, 6].filter(d => this.days().has(today(w * 7 + d))).length })));
  constructor() { super(); const id = this.api.me()!.id; void this.run(async () => { const [m, d] = await Promise.all([this.api.messages(id), this.api.workoutDays(id, today(27))]); this.messages.set(m); this.days.set(d); }); }
}

@Component({ selector: 'syc-account', imports: [DatePipe], template: `
<main class="narrow"><h1>My account</h1>
  <section class="pan"><h2>Plan: {{ api.me()!.plan }}</h2>@if (until(); as u) { <p>Paid until {{ u | date: 'd MMMM y' }}.</p> }<p class="s">To change your plan, message your coach.</p>
    @for (y of pays(); track y.id) { <div class="li"><div><b>{{ money(y.amount_paise) }}, {{ y.purpose }}</b><br><span class="s">{{ y.status === 'paid' ? 'Paid ' + ((y.paid_at ?? y.created_at) | date: 'd MMM y') : y.status === 'pending' ? 'Waiting for payment' : 'Link no longer open' }}</span>
      @if (y.status === 'pending' && y.link_url) { <br><a [href]="y.link_url" target="_blank" rel="noopener">Pay now</a> }</div></div> }</section>
  <section class="pan"><h2>AI and my data</h2><p>If you allow it, AI writes a first draft of your weekly note from your workout, energy and habit numbers. It never gets your name, email or pain reports. Your coach checks every note before you see it.</p>
    <button [attr.aria-pressed]="api.me()!.ai_consent" [disabled]="busy()" (click)="ai()">{{ api.me()!.ai_consent ? 'Allowed. Tap to turn off' : 'Off. Tap to allow' }}</button><p class="err" role="alert">{{ error() }}</p></section>
  <section class="pan"><h2>Copy of my data</h2><p>Download everything you've logged and received in the app as one file.</p>
    <button [disabled]="busy()" (click)="download()">Download my data</button></section>
  <section class="pan"><h2>Delete my data</h2>
    @if (asked(); as day) { <p>You asked us to delete your data on {{ day | date: 'd MMMM' }}. Your coach will confirm it with you, then your login, plan, logs and messages are deleted for good.</p>
      <button [disabled]="busy()" (click)="keep()">Keep my account</button> }
    @else { <p>This deletes your login, plan, logs and messages for good. Your coach confirms it with you first. Copies in our weekly backups are removed within 8 weeks. Payment amounts and dates stay in our accounts, without your name.</p>
      <button [disabled]="busy() || !ready()" (click)="erase()">Ask to delete my data</button> }
    <span role="status">{{ note() }}</span></section>
</main>` })
export class Account extends Page {
  readonly asked = signal<string | null>(null); readonly ready = signal(false); readonly pays = signal<Payment[]>([]); readonly money = rupees;
  readonly until = computed(() => this.pays().filter(p => p.status === 'paid').map(p => p.covers_until).sort().at(-1) ?? null);
  constructor() { super(); void this.run(async () => { const [d, p] = await Promise.all([this.api.deletionAsked(), this.api.payments(this.api.me()!.id)]); this.asked.set(d); this.pays.set(p); this.ready.set(true); }); }
  ai() { void this.run(() => this.api.setAi(!this.api.me()!.ai_consent)); }
  download() { void this.run(async () => {
    const url = URL.createObjectURL(new Blob([JSON.stringify(await this.api.myData(), null, 2)], { type: 'application/json' })), a = document.createElement('a');
    a.href = url; a.download = `strong-years-club-my-data-${today()}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  }, 'Downloaded. Look in your Downloads folder.'); }
  erase() { if (!confirm('Ask to delete your data? Your coach will confirm it with you first.')) return; void this.run(async () => { await this.api.askDeletion(); this.asked.set(await this.api.deletionAsked()); }, 'Sent to your coach.'); }
  keep() { void this.run(async () => { await this.api.cancelDeletion(); this.asked.set(null); }, 'Your account stays as it is.'); }
}
