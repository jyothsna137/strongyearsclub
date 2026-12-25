import { Component, signal } from '@angular/core'; import { DatePipe } from '@angular/common'; import { FormsModule } from '@angular/forms';
import { Page } from './base'; import { today, type Meal } from './api';

// Food journal for Premium and Pro: text only, no photos and no numbers. Notes come only from the coach.
@Component({ selector: 'syc-food', imports: [DatePipe, FormsModule], template: `
<main class="narrow"><h1>Food journal</h1>
  @if (!premium) { <section class="pan"><p>The food journal comes with the Premium and Pro plans. Message your coach if you'd like to add it.</p></section> }
  @else {
    <p class="s">Write what you ate in a few words. No numbers needed. Your coach reads it and may add a note.</p><p class="err" role="alert">{{ error() }}</p>
    <section class="pan"><form (ngSubmit)="add()"><div class="row"><label>Day<select name="d" [(ngModel)]="day">@for (d of days; track d) { <option [value]="d">{{ d === days[0] ? 'Today' : d === days[1] ? 'Yesterday' : (d | date: 'EEE d MMM') }}</option> }</select></label>
        <label>Meal<select name="s" [(ngModel)]="slot"><option value="breakfast">Breakfast</option><option value="lunch">Lunch</option><option value="dinner">Dinner</option><option value="snack">Snack</option></select></label></div>
      <label>What you had<input name="b" [(ngModel)]="body" maxlength="300" placeholder="For example: 2 rotis, dal, salad, curd"></label>
      <button class="p" [disabled]="busy() || !body.trim()">Add</button><span role="status">{{ note() }}</span></form></section>
    <section class="pan"><h2>This week</h2>@for (m of meals(); track m.id) { <div class="li"><div><b>{{ m.day === days[0] ? 'Today' : (m.day | date: 'EEE d MMM') }}, {{ m.slot }}</b><br>{{ m.body }}
        @if (m.coach_note) { <p class="s pre">From your coach: {{ m.coach_note }}</p> }</div><button [disabled]="busy()" (click)="remove(m)" [attr.aria-label]="'Remove ' + m.slot + ' on ' + m.day">Remove</button></div> }
      @empty { <p>{{ loaded() ? 'Nothing logged yet this week.' : 'Loading…' }}</p> }</section> }
</main>` })
export class Food extends Page {
  readonly premium = this.api.me()!.plan !== 'basic'; readonly days = [0, 1, 2, 3, 4, 5, 6].map(n => today(n));
  readonly meals = signal<Meal[]>([]); readonly loaded = signal(false); day = this.days[0]; slot = this.guess(); body = '';
  constructor() { super(); if (this.premium) void this.run(() => this.load()); }
  private guess() { const h = new Date().getHours(); return h < 11 ? 'breakfast' : h < 16 ? 'lunch' : h < 19 ? 'snack' : 'dinner'; }
  private async load() { this.meals.set(await this.api.meals(this.api.me()!.id, this.days[6])); this.loaded.set(true); }
  add() { void this.run(async () => { await this.api.addMeal(this.day, this.slot, this.body.trim()); this.body = ''; await this.load(); }, 'Added.'); }
  remove(m: Meal) { void this.run(async () => { await this.api.removeMeal(m.id); await this.load(); }, 'Removed.'); }
}
