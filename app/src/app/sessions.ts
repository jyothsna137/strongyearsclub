import { Component, signal } from '@angular/core'; import { DatePipe } from '@angular/common'; import { FormsModule } from '@angular/forms';
import { Page } from './base'; import { KINDS, type Kind, type OpenSession, type Plan, type Slot } from './api';

// Member: book a place, cancel it, and join with the link once booked.
@Component({ selector: 'syc-sessions', imports: [DatePipe], template: `
<main class="narrow"><h1>Sessions</h1><p class="s">Live sessions your plan includes. The joining link appears once you've booked.</p><p class="err" role="alert">{{ error() }}</p><span role="status">{{ note() }}</span>
  <section class="pan">@for (s of list(); track s.id) {
    <div class="li"><div><b>{{ s.title }}</b><br><span class="s">{{ kinds[s.kind] }} · {{ s.starts_at | date: 'EEE d MMM, h:mm a' }} · {{ s.minutes }} min@if (!s.booked) { · {{ s.places_left === 0 ? 'Full' : s.places_left === 1 ? '1 place left' : s.places_left + ' places left' }} }</span>
      @if (s.booked) { <br><span class="s">You're booked.@if (s.link) { <a [href]="s.link" target="_blank" rel="noopener">Join the session</a> } @else { Your coach will send the link. }</span> }</div>
      @if (s.booked) { <button [disabled]="busy()" (click)="cancel(s)">Cancel my place</button> } @else { <button class="p" [disabled]="busy() || s.places_left === 0" (click)="book(s)">Book</button> }</div>
  } @empty { <p>{{ loaded() ? 'No sessions are open right now. Your coach will add new ones soon.' : 'Loading…' }}</p> }</section></main>` })
export class Sessions extends Page {
  readonly list = signal<OpenSession[]>([]); readonly loaded = signal(false); readonly kinds = KINDS;
  constructor() { super(); void this.run(() => this.load()); }
  private async load() { this.list.set(await this.api.openSessions()); this.loaded.set(true); }
  book(s: OpenSession) { void this.run(async () => { try { await this.api.book(s.id); } finally { await this.load(); } }, 'Booked.'); }
  cancel(s: OpenSession) { void this.run(async () => { await this.api.unbook(s.id); await this.load(); }, 'Your place is cancelled.'); }
}

// Coach: open slots with a number of places, see who booked, and cancel.
@Component({ selector: 'syc-slots', imports: [DatePipe, FormsModule], template: `
<main><h1>Sessions</h1><p class="err" role="alert">{{ error() }}</p><div class="g2">
  <section class="pan"><h2>Coming up</h2>@for (s of slots(); track s.id) {
    <div class="li"><div><b>{{ s.title }}</b>@if (s.cancelled) { <span class="tag">Cancelled</span> }<br><span class="s">{{ kinds[s.kind] }} · {{ s.starts_at | date: 'EEE d MMM, h:mm a' }} · {{ s.booked.length }} of {{ s.capacity }} booked · {{ s.min_plan }} and up</span>
      @if (s.booked.length) { <br><span class="s">{{ s.booked.join(', ') }}</span> }@if (!s.link) { <br><span class="s">No joining link yet.</span> }</div>
      @if (!s.cancelled) { <button [disabled]="busy()" (click)="cancel(s)">Cancel session</button> }</div>
  } @empty { <p>No sessions yet. Open your first one.</p> }</section>
  <section class="pan"><h2>Open a session</h2>
    <form (ngSubmit)="add()"><label>Type<select name="k" [(ngModel)]="x.session_kind" (ngModelChange)="kind($event)"><option value="group">Group session</option><option value="one_to_one">One-to-one session</option><option value="call">Private call</option></select></label>
      <label>Title<input name="t" [(ngModel)]="x.session_title" maxlength="80" required></label>
      <div class="row"><label>Date and time<input name="d" type="datetime-local" [(ngModel)]="when" required></label><label>Minutes<input name="m" type="number" min="10" max="180" [(ngModel)]="x.length_minutes"></label>
        <label>Places<input name="c" type="number" min="1" max="50" [(ngModel)]="x.places" [disabled]="x.session_kind !== 'group'"></label></div>
      <label>Who can book<select name="p" [(ngModel)]="x.plan_needed"><option value="basic">Every member</option><option value="premium">Premium and Pro</option><option value="pro">Pro only</option></select></label>
      <label>Joining link (only people who book see it)<input name="l" type="url" [(ngModel)]="x.link" placeholder="https://"></label>
      <button class="p" [disabled]="busy() || !x.session_title.trim() || !when">Open session</button></form><span role="status">{{ note() }}</span></section></div></main>` })
export class Slots extends Page {
  readonly slots = signal<Slot[]>([]); readonly kinds = KINDS; when = '';
  x = { session_kind: 'group' as Kind, session_title: '', starts: '', length_minutes: 45, places: 8, plan_needed: 'premium' as Plan, link: '' };
  constructor() { super(); void this.run(async () => this.slots.set(await this.api.slots())); }
  kind(k: Kind) { this.x.places = k === 'group' ? 8 : 1; this.x.plan_needed = k === 'one_to_one' ? 'pro' : 'premium'; }
  add() { void this.run(async () => { await this.api.openSlot({ ...this.x, starts: new Date(this.when).toISOString() }); this.slots.set(await this.api.slots()); this.x.session_title = ''; this.x.link = ''; this.when = ''; }, 'Session opened. Members can book it now.'); }
  cancel(s: Slot) { if (!confirm(`Cancel "${s.title}"? Everyone who booked gets a message.`)) return; void this.run(async () => { await this.api.cancelSlot(s.id); this.slots.set(await this.api.slots()); }, 'Cancelled. Everyone who booked has a message.'); }
}
