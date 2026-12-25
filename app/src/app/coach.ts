import { Component, computed, inject, signal } from '@angular/core'; import { FormsModule } from '@angular/forms'; import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Page } from './base'; import { rupees, today, type Alert, type Draft, type Item, type Meal, type Message, type Payment, type Plan, type Profile, type Video } from './api';

@Component({ selector: 'syc-coach', imports: [RouterLink], template: `
<main><div><h1>{{ title() }}</h1><p class="s">Most urgent first</p></div><p class="err" role="alert">{{ error() }}</p>
  <section class="pan">@for (a of alerts(); track $index) {
    <div class="li"><div><b>{{ text(a) }}</b><br><span class="s">{{ hint(a) }}</span></div>
      @if (a.urgency === 0) { <span class="tag w">Urgent</span> }
      @if (a.kind === 'pain') { <button [disabled]="busy()" (click)="close(a)">I've checked this</button> }
      @if (a.kind === 'food') { <button [disabled]="busy()" (click)="checked(a)">I've checked in</button> }
      @if (a.kind === 'delete') { <button [disabled]="busy()" (click)="erase(a)">Delete their data</button> }
      @if (a.kind === 'quiet') { <button [disabled]="busy()" (click)="checkIn(a)">Write a check-in</button> }
      <a class="b" [routerLink]="a.kind === 'draft' ? '/coach/drafts' : ['/coach/members', a.member_id]">Open</a></div>
  } @empty { <p>{{ loaded() ? 'Everyone is on track.' : 'Loading…' }}</p> }</section><span role="status">{{ note() }}</span></main>` })
export class CoachToday extends Page {
  readonly alerts = signal<Alert[]>([]); readonly loaded = signal(false);
  readonly title = computed(() => { const n = this.alerts().length; return !this.loaded() ? 'Today' : n === 0 ? 'Nothing needs you right now' : n === 1 ? '1 thing needs you today' : `${n} things need you today`; });
  constructor() { super(); this.load(); }
  text = (a: Alert) => a.kind === 'food' ? `Please check in personally with ${a.name}` : a.kind === 'renew' ? (+a.detail > 0 ? `${a.name}'s plan ends in ${a.detail} day${a.detail === '1' ? '' : 's'}` : +a.detail === 0 ? `${a.name}'s plan ends today` : `${a.name}'s plan ended ${-a.detail} day${a.detail === '-1' ? '' : 's'} ago`) : a.kind === 'delete' ? `${a.name} asked to delete their data` : a.kind === 'pain' ? (a.detail === 'warning' ? `${a.name} reported a warning sign` : `${a.name} reported pain: ${a.detail}`) : a.kind === 'quiet' ? `${a.name} has been quiet for ${a.detail} days` : a.detail === 'quiet' ? `A check-in for ${a.name} is ready to check` : `A weekly note for ${a.name} is ready to check`;
  hint = (a: Alert) => a.kind === 'food' ? (a.detail === 'risk' ? 'Their food journal had a warning sign.' : 'Their food journal shows skipped meals on several days.') + ' Ask how they are, not about food rules. If it helps, mention Tele-MANAS, India\'s free mental health line: 14416. No AI tips go to them until you close this.' : a.kind === 'renew' ? 'Open their page to send a payment link or record a payment. The app never pauses anyone by itself.' : a.kind === 'delete' ? `Asked on ${a.detail}. Settle anything owed first. Deleting cannot be undone.` : a.kind === 'pain' ? (a.detail === 'warning' ? 'Call now. The app told them to stop and get medical help.' : 'Check before the next workout.') : a.kind === 'quiet' ? 'Send a short, personal message.' : a.detail === 'quiet' ? 'Written from a template. Nothing is sent until you approve it.' : 'AI draft. Nothing is sent until you approve it.';
  load() { void this.run(async () => { this.alerts.set(await this.api.alerts()); this.loaded.set(true); }); }
  private readonly router = inject(Router);
  checkIn(a: Alert) { void this.run(async () => { await this.api.draftQuiet(a.member_id); await this.router.navigate(['/coach/drafts']); }); }
  erase(a: Alert) {
    if (!confirm(`Delete ${a.name}'s login, plan, logs and messages for good? This cannot be undone.`)) return;
    void this.run(async () => { await this.api.deleteMember(a.member_id); this.alerts.set(await this.api.alerts()); }, 'Deleted. Their backup copies go within 8 weeks.');
  }
  checked(a: Alert) { void this.run(async () => { await this.api.closeFood(a.ref!); this.alerts.set(await this.api.alerts()); }); }
  close(a: Alert) { void this.run(async () => { await this.api.closePain(a.ref!); this.alerts.set(await this.api.alerts()); }); }
}

@Component({ selector: 'syc-drafts', imports: [FormsModule], template: `
<main><div><h1>Notes to check</h1><p>The app writes, you decide. Edit anything before you send it.</p></div>
  <div class="row"><button [disabled]="busy()" (click)="make()">Write this week's drafts now</button><button [disabled]="busy()" (click)="food()">Write food tips now</button><span role="status">{{ note() }}</span></div><p class="err" role="alert">{{ error() }}</p>
  @for (d of drafts(); track d.id) { <section class="pan"><h2>{{ names()[d.member_id] }}</h2>@if (d.meal_id && meals()[d.meal_id]; as m) { <p class="s">Their {{ m.slot }} on {{ m.day }}: {{ m.body }}</p> }<label>{{ d.kind === 'quiet' ? 'Check-in, from a template' : d.kind === 'meal' ? 'Food tip, written by AI. It shows under their meal.' : 'Weekly note, written by AI' }}<textarea [name]="'d' + d.id" [(ngModel)]="d.body" maxlength="2000"></textarea></label>
    <div class="row"><button class="p" [disabled]="busy() || !d.body.trim()" (click)="review(d, true)">Approve and send</button><button [disabled]="busy()" (click)="review(d, false)">Reject</button></div></section> }
  @empty { <p>No drafts are waiting. Weekly notes are written every Sunday evening for members who allow AI. Check-ins are written when you ask for one from Today.</p> }</main>` })
export class Drafts extends Page {
  readonly drafts = signal<Draft[]>([]); readonly names = signal<Record<string, string>>({}); readonly meals = signal<Record<number, Meal>>({});
  constructor() { super(); void this.run(() => this.load()); }
  private async load() { const [d, m, f] = await Promise.all([this.api.drafts(), this.api.members(), this.api.recentMeals(today(10))]); this.names.set(Object.fromEntries(m.map(x => [x.id, x.name]))); this.meals.set(Object.fromEntries(f.map(x => [x.id, x]))); this.drafts.set(d); }
  review(d: Draft, ok: boolean) { void this.run(async () => { await this.api.review(d.id, ok, d.body); this.drafts.update(l => l.filter(x => x.id !== d.id)); }, ok ? 'Sent.' : 'Rejected. The member sees nothing.'); }
  food() { void this.run(async () => { const r = await this.api.makeMealDrafts(); await this.load(); if (r.failed) throw new Error(`${r.made} written, ${r.failed} failed. Please try again.`); }, 'Done.'); }
  make() { void this.run(async () => { const r = await this.api.makeDrafts(); await this.load(); if (r.failed) throw new Error(`${r.made} written, ${r.failed} failed. Please try again.`); }, 'Done.'); }
}

@Component({ selector: 'syc-members', imports: [FormsModule, RouterLink], template: `
<main><h1>Members</h1><p class="err" role="alert">{{ error() }}</p><div class="g2">
  <section class="pan">@for (m of members(); track m.id) { <div class="li"><div><b>{{ m.name }}</b><br><span class="s">{{ m.plan }}, {{ m.status }}</span></div><a class="b" [routerLink]="['/coach/members', m.id]">Open</a></div> } @empty { <p>Add your first member.</p> }</section>
  <section class="pan"><h2>Add a member</h2><p class="s">Do this after they've paid. They can then log in with this email.</p>
    <form (ngSubmit)="add()"><label>Name<input name="n" [(ngModel)]="name" maxlength="60" required></label><label>Email<input name="e" type="email" [(ngModel)]="email" required></label>
      <label>Plan<select name="p" [(ngModel)]="plan"><option>basic</option><option>premium</option><option>pro</option></select></label><button class="p" [disabled]="busy() || !name.trim() || !email.trim()">Add member</button></form><span role="status">{{ note() }}</span></section></div></main>` })
export class Members extends Page {
  readonly members = signal<Profile[]>([]); name = ''; email = ''; plan: Plan = 'premium';
  constructor() { super(); void this.run(async () => this.members.set(await this.api.members())); }
  add() { void this.run(async () => { await this.api.invite({ name: this.name, email: this.email.trim(), plan: this.plan }); this.members.set(await this.api.members()); this.name = this.email = ''; }, 'Added. Ask them to log in with that email.'); }
}

@Component({ selector: 'syc-member', imports: [FormsModule, RouterLink], template: `
<main><a routerLink="/coach/members">Back to members</a>@if (m(); as p) { <h1>{{ p.name }}</h1><p class="err" role="alert">{{ error() }}</p><span role="status">{{ note() }}</span>
  <div class="g2"><section class="pan"><h2>Exercises</h2>@for (i of items(); track i.id) { <div class="li"><div><b>{{ i.name }}</b><br><span class="s">Workout {{ i.workout }}: {{ i.sets }} sets of {{ i.reps }}@if (i.kg) {, {{ i.kg }} kg}@if (i.video_id) {, with video}</span></div><button [disabled]="busy()" (click)="remove(i)">Remove</button></div> } @empty { <p>No exercises yet.</p> }
    <p class="s">The member gets three workouts a week. Put each exercise in workout 1, 2 or 3, or leave them all in 1 to repeat the same workout.</p>
    <form (ngSubmit)="add()"><label>Exercise<input name="x" [(ngModel)]="x.name" maxlength="80" required></label><div class="row"><label>Sets<input name="s" type="number" min="1" max="10" [(ngModel)]="x.sets"></label><label>Reps or time<input name="r" [(ngModel)]="x.reps" maxlength="20"></label><label>Weight in kg<input name="k" type="number" min="0" step="0.5" [(ngModel)]="x.kg"></label><label>Workout<select name="w" [(ngModel)]="x.workout"><option [ngValue]="1">1</option><option [ngValue]="2">2</option><option [ngValue]="3">3</option></select></label></div>
    <label>Video (optional)<select name="v" [(ngModel)]="x.video_id"><option [ngValue]="null">No video</option>@for (v of videos(); track v.id) { <option [ngValue]="v.id">{{ v.title }} ({{ v.min_plan }} and up)</option> }</select></label><button class="p" [disabled]="busy() || !x.name.trim() || !x.reps.trim()">Add exercise</button></form></section>
  <div class="col"><section class="pan"><h2>Membership</h2><label>Plan<select name="p" [ngModel]="p.plan" (ngModelChange)="change({ plan: $event })"><option>basic</option><option>premium</option><option>pro</option></select></label><label>Status<select name="st" [ngModel]="p.status" (ngModelChange)="change({ status: $event })"><option>active</option><option>paused</option><option>left</option></select></label></section>
    <section class="pan"><h2>Send a message</h2><label>Message<textarea name="ms" [(ngModel)]="text" maxlength="2000"></textarea></label><button class="p" [disabled]="busy() || !text.trim()" (click)="send()">Send</button>@if (last(); as l) { <p class="s pre">Last sent: {{ l.body }}</p> }</section>
    <section class="pan"><h2>Payments</h2>
      @for (y of pays(); track y.id) { <div class="li"><div><b>{{ money(y.amount_paise) }}, {{ y.purpose }}</b><br><span class="s">{{ y.status === 'paid' ? 'Paid' : y.status === 'pending' ? 'Waiting for payment' : y.status === 'expired' ? 'Link expired' : 'Cancelled' }} · {{ y.method === 'razorpay' ? 'Razorpay' : y.method === 'upi' ? 'UPI' : y.method === 'bank' ? 'Bank transfer' : 'Cash' }} · covers until {{ y.covers_until }}</span>
        @if (y.status === 'pending' && y.link_url) { <br><a [href]="y.link_url" target="_blank" rel="noopener">{{ y.link_url }}</a> }</div></div> } @empty { <p class="s">No payments yet.</p> }
      <form (ngSubmit)="link()"><div class="row"><label>Amount in ₹<input name="pr" type="number" min="1" step="1" [(ngModel)]="pay.rupees"></label><label>Covers until<input name="pu" type="date" [(ngModel)]="pay.until"></label></div>
        <label>What it is for<input name="pp" [(ngModel)]="pay.purpose" maxlength="120" placeholder="Premium, 12 weeks"></label>
        <div class="row"><button class="p" [disabled]="busy() || !payOk()">Create payment link</button>
          <select name="pm" [(ngModel)]="pay.paid_by" aria-label="How they paid"><option value="upi">UPI</option><option value="bank">Bank transfer</option><option value="cash">Cash</option></select>
          <button type="button" [disabled]="busy() || !payOk()" (click)="record()">Record as paid</button></div></form>
      @if (made()) { <p class="s">Razorpay has emailed the link. You can also share it: <a [href]="made()" target="_blank" rel="noopener">{{ made() }}</a></p> }</section>
    <section class="pan"><h2>Food journal, last 7 days</h2>@for (f of meals(); track f.id) { <div class="li"><div><b>{{ f.day }}, {{ f.slot }}</b><br>{{ f.body }}
        <label class="s">Your note under this meal<textarea [name]="'mn' + f.id" [(ngModel)]="f.coach_note" maxlength="600"></textarea></label><button [disabled]="busy()" (click)="noteMeal(f)">Save note</button></div></div> } @empty { <p class="s">No meals logged this week.</p> }</section>
    <section class="pan"><h2>Private note</h2><label>Only coaches see this<textarea name="no" [(ngModel)]="memo" maxlength="4000"></textarea></label><button [disabled]="busy()" (click)="save()">Save note</button></section></div></div> } @else { <p>{{ error() || 'Loading…' }}</p> }</main>` })
export class Member extends Page {
  private readonly id = inject(ActivatedRoute).snapshot.paramMap.get('id')!;
  readonly m = signal<Profile | null>(null); readonly items = signal<Item[]>([]); readonly last = signal<Message | null>(null); readonly videos = signal<Video[]>([]); readonly pays = signal<Payment[]>([]); readonly meals = signal<Meal[]>([]); readonly made = signal(''); readonly money = rupees; pay = { rupees: null as number | null, until: '', purpose: '', paid_by: 'upi' }; memo = ''; text = ''; x = { name: '', sets: 3, reps: '10', kg: null as number | null, workout: 1, video_id: null as number | null };
  constructor() { super(); void this.run(async () => { const [all, i, n, s, v, y, f] = await Promise.all([this.api.members(), this.api.items(this.id), this.api.note(this.id), this.api.messages(this.id), this.api.videos(), this.api.payments(this.id), this.api.meals(this.id, today(7))]); this.items.set(i); this.videos.set(v); this.pays.set(y); this.meals.set(f); this.memo = n; this.last.set(s[0] ?? null); const p = all.find(a => a.id === this.id); if (!p) throw new Error('Member not found.'); this.m.set(p); }); }
  private async reload() { this.items.set(await this.api.items(this.id)); }
  add() { void this.run(async () => { await this.api.addItem({ member_id: this.id, name: this.x.name.trim(), sets: this.x.sets, reps: this.x.reps.trim(), kg: this.x.kg || null, position: this.items().length, workout: this.x.workout, video_id: this.x.video_id }); this.x = { name: '', sets: 3, reps: '10', kg: null, workout: this.x.workout, video_id: null }; await this.reload(); }); }
  remove(i: Item) { void this.run(async () => { await this.api.removeItem(i.id); await this.reload(); }); }
  change(c: Partial<Pick<Profile, 'plan' | 'status'>>) { void this.run(async () => { await this.api.updateMember(this.id, c); this.m.update(p => ({ ...p!, ...c })); }, 'Saved.'); }
  save() { void this.run(() => this.api.saveNote(this.id, this.memo), 'Note saved.'); }
  noteMeal(f: Meal) { void this.run(() => this.api.mealNote(f.id, f.coach_note ?? ''), 'Note saved. They see it under the meal.'); }
  payOk = () => !!this.pay.rupees && this.pay.rupees >= 1 && !!this.pay.until && !!this.pay.purpose.trim();
  link() { void this.run(async () => { const r = await this.api.paymentLink({ member: this.id, rupees: this.pay.rupees!, purpose: this.pay.purpose.trim(), until: this.pay.until }); this.made.set(r.url); this.pays.set(await this.api.payments(this.id)); }, 'Payment link made.'); }
  record() { void this.run(async () => { await this.api.recordPayment({ member: this.id, rupees: this.pay.rupees!, paid_by: this.pay.paid_by, about: this.pay.purpose.trim(), until: this.pay.until }); this.pays.set(await this.api.payments(this.id)); this.pay = { rupees: null, until: '', purpose: '', paid_by: this.pay.paid_by }; }, 'Payment recorded.'); }
  send() { void this.run(async () => { await this.api.send(this.id, this.text.trim()); this.last.set((await this.api.messages(this.id))[0]); this.text = ''; }, 'Sent.'); }
}

@Component({ selector: 'syc-videos', imports: [FormsModule], template: `
<main><div><h1>Videos</h1><p>Private exercise videos. Members watch them from their workout, through a link that stops working after an hour.</p></div><p class="err" role="alert">{{ error() }}</p>
  <div class="g2"><section class="pan"><h2>Your videos</h2>@for (v of videos(); track v.id) { <div class="li"><div><b>{{ v.title }}</b><br><span class="s">{{ v.min_plan }} plan and up</span></div><button [disabled]="busy()" (click)="watch(v)">Watch</button><button [disabled]="busy()" (click)="remove(v)">Remove</button></div> } @empty { <p>No videos yet.</p> }
    @if (playing()) { <video controls playsinline [src]="playing()" style="width:100%;margin-top:12px"></video> }</section>
  <section class="pan"><h2>Add a video</h2><p class="s">Use the MP4 the photo tool makes, up to 200 MB. Then pick it on an exercise in Members.</p>
    <form (ngSubmit)="add()"><label>Title<input name="t" [(ngModel)]="title" maxlength="80" required></label>
      <label>Who can watch<select name="p" [(ngModel)]="plan"><option value="basic">Every member</option><option value="premium">Premium and Pro</option><option value="pro">Pro only</option></select></label>
      <label>Video file<input name="f" type="file" accept="video/mp4" (change)="pick($event)"></label>
      <button class="p" [disabled]="busy() || !title.trim() || !file">{{ busy() ? 'Uploading…' : 'Upload' }}</button></form><span role="status">{{ note() }}</span></section></div></main>` })
export class Videos extends Page {
  readonly videos = signal<Video[]>([]); readonly playing = signal(''); title = ''; plan: Plan = 'basic'; file: File | null = null;
  constructor() { super(); void this.run(async () => this.videos.set(await this.api.videos())); }
  pick(e: Event) { this.file = (e.target as HTMLInputElement).files?.[0] ?? null; }
  add() { void this.run(async () => { await this.api.addVideo(this.file!, this.title, this.plan); this.videos.set(await this.api.videos()); this.title = ''; }, 'Uploaded. Now pick it on an exercise in Members.'); }
  watch(v: Video) { void this.run(async () => this.playing.set(await this.api.videoLink(v.path))); }
  remove(v: Video) { if (!confirm(`Remove "${v.title}"? Exercises that use it will show no video.`)) return; void this.run(async () => { await this.api.removeVideo(v); this.videos.set(await this.api.videos()); }, 'Removed.'); }
}
