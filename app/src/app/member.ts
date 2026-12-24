import { Component, computed, signal } from '@angular/core'; import { DatePipe } from '@angular/common';
import { Page } from './base'; import { today, type Day, type Item, type Message } from './api';
const HABITS = [['sleep', 'Slept 7 hours'], ['steps', '8,000 steps'], ['protein', 'Protein in each meal'], ['screens', 'Screens off by 11']];

@Component({ selector: 'syc-today', imports: [DatePipe], template: `
<main>
  <div><h1>Hello, {{ api.me()!.name }}</h1><p class="s">{{ now | date: 'EEEE, d MMMM' }}, week {{ week }}</p></div>
  @if (api.me()!.status === 'paused') { <p class="stop">Your membership is paused, so logging is off. Message your coach when you're ready to start again.</p> }
  @if (pain().includes('warning')) { <p class="stop">Stop exercising and get medical help now. In India, call 112. Don't train again until a doctor and your coach say it's fine.</p> }
  <p class="err" role="alert">{{ error() }}</p>
  <div class="g2">
    <section class="pan"><h2>Your workout</h2>
      @for (i of items(); track i.id) {
        <div class="li"><div><b>{{ i.name }}</b><br><span class="s">{{ i.sets }} sets of {{ i.reps }}@if (i.kg) {, {{ i.kg }} kg}</span></div>
          <div class="sq">@for (n of range(i.sets); track n) { <button [attr.aria-pressed]="(sets()[i.id] ?? 0) >= n" [attr.aria-label]="i.name + ', set ' + n" [disabled]="busy()" (click)="tap(i, n)">{{ n }}</button> }</div></div>
      } @empty { <p>{{ loaded() ? "Your coach hasn't added your exercises yet." : 'Loading…' }}</p> }
      @if (items().length) { <p class="s">{{ done() }} of {{ total() }} sets done. Three workouts a week is the goal, on any days that suit you.</p> }
    </section>
    <div class="col">
      <section class="pan"><h2>Energy today</h2><div class="sq">@for (n of range(5); track n) { <button [attr.aria-pressed]="day().energy === n" [attr.aria-label]="'Energy ' + n + ' of 5'" [disabled]="busy()" (click)="energy(n)">{{ n }}</button> }</div><small>1 is drained, 5 is great. On a 1 or 2, do fewer sets.</small></section>
      <section class="pan"><h2>Habits</h2><div class="row">@for (h of habits; track h[0]) { <button [attr.aria-pressed]="day().habits.includes(h[0])" [disabled]="busy()" (click)="habit(h[0])">{{ h[1] }}</button> }</div></section>
      <section class="pan"><h2>Pain or stiffness</h2>
        @if (pain().length) { <p>Your coach has been told and will check it before your next workout.</p> } @else { <p class="s">Tap where it hurts. Your coach will see it.</p> }
        <div class="row">@for (a of ['back', 'knee', 'shoulder', 'neck', 'other']; track a) { <button class="cap" [attr.aria-pressed]="pain().includes(a)" [disabled]="busy() || pain().includes(a)" (click)="hurt(a)">{{ a }}</button> }</div>
        <button [disabled]="busy() || pain().includes('warning')" (click)="hurt('warning')">Chest pain, fainting or trouble breathing</button></section>
    </div>
  </div>
</main>` })
export class Today extends Page {
  readonly habits = HABITS; readonly now = new Date(); private readonly date = today();
  readonly week = Math.max(1, Math.floor((Date.now() - Date.parse(this.api.me()!.started_on)) / 6048e5) + 1);
  readonly items = signal<Item[]>([]); readonly sets = signal<Record<number, number>>({}); readonly day = signal<Day>({ energy: null, habits: [] }); readonly pain = signal<string[]>([]); readonly loaded = signal(false);
  readonly total = computed(() => this.items().reduce((a, i) => a + i.sets, 0)); readonly done = computed(() => this.items().reduce((a, i) => a + (this.sets()[i.id] ?? 0), 0));
  range = (n: number) => Array.from({ length: n }, (_, i) => i + 1);
  constructor() { super(); const id = this.api.me()!.id; void this.run(async () => { const [i, s, d, p] = await Promise.all([this.api.items(id), this.api.sets(this.date), this.api.day(this.date), this.api.openPain(id)]); this.items.set(i); this.sets.set(s); this.day.set(d); this.pain.set(p); this.loaded.set(true); }); }
  tap(i: Item, n: number) { const v = this.sets()[i.id] === n ? n - 1 : n; void this.run(async () => { await this.api.saveSets(this.date, i.id, v); this.sets.update(s => ({ ...s, [i.id]: v })); }); }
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

@Component({ selector: 'syc-account', template: `
<main class="narrow"><h1>My account</h1>
  <section class="pan"><h2>Plan: {{ api.me()!.plan }}</h2><p class="s">To change your plan, message your coach.</p></section>
  <section class="pan"><h2>AI and my data</h2><p>If you allow it, AI writes a first draft of your weekly note from your workout, energy and habit numbers. It never gets your name, email or pain reports. Your coach checks every note before you see it.</p>
    <button [attr.aria-pressed]="api.me()!.ai_consent" [disabled]="busy()" (click)="ai()">{{ api.me()!.ai_consent ? 'Allowed. Tap to turn off' : 'Off. Tap to allow' }}</button><p class="err" role="alert">{{ error() }}</p></section>
  <section class="pan"><h2>Copy or delete my data</h2><p>Email <a href="mailto:coachrajath@strongyearsclub.com">coachrajath&#64;strongyearsclub.com</a> and we'll confirm it with you.</p></section>
</main>` })
export class Account extends Page { ai() { void this.run(() => this.api.setAi(!this.api.me()!.ai_consent)); } }
