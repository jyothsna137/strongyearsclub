import { Component, inject, signal } from '@angular/core'; import { FormsModule } from '@angular/forms'; import { Router } from '@angular/router';
import { Page } from './base'; import type { Second } from './api';
@Component({ selector: 'syc-login', imports: [FormsModule], template: `
<main class="narrow">
  <img src="icon.svg" alt="" width="84">
  @if (!api.ready) { <h1>Almost ready</h1><p>Add your Supabase address and publishable key to <b>public/config.js</b>, or run <b>npm run demo</b> to try the app with sample people.</p> }
  @else if (second(); as x) {
    <h1>{{ x.step === 'enrol' ? 'Protect the coach account' : 'One more step' }}</h1>
    @if (x.step === 'enrol') { <p>Scan this with an authenticator app, such as Google Authenticator. You do this once.</p><img class="qr" [src]="x.qr" alt="QR code for your authenticator app"><p class="s">Can't scan? Enter this key: {{ x.secret }}</p> }
    <form (ngSubmit)="finish()"><label>6-digit code from your authenticator app<input name="t" [(ngModel)]="totp" inputmode="numeric" autocomplete="one-time-code" maxlength="6" required></label><button class="p" [disabled]="busy()">Continue</button></form>
  } @else if (noAccess()) { <h1>No membership yet</h1><p>Your login works, but it isn't linked to a membership. Please message your coach.</p><button (click)="restart()">Use another email</button> }
  @else if (!sent()) {
    <h1>Log in</h1><p>Enter your email and we'll send you a code. Members, use the email you gave your coach.</p>
    <form (ngSubmit)="ask()"><label>Email<input name="e" type="email" [(ngModel)]="email" autocomplete="email" required></label><button class="p" [disabled]="busy()">Send my code</button></form>
  } @else {
    <h1>Check your email</h1><p>If {{ email }} has a login, a code is on its way.</p>
    <form (ngSubmit)="enter()"><label>Code<input name="c" [(ngModel)]="code" inputmode="numeric" autocomplete="one-time-code" maxlength="10" required></label><button class="p" [disabled]="busy()">Log in</button></form><button (click)="restart()">Use another email</button>
  }
  <p class="err" role="alert">{{ error() }}</p>
</main>` })
export class Login extends Page {
  private readonly router = inject(Router);
  email = ''; code = ''; totp = ''; readonly sent = signal(false); readonly second = signal<Second | null>(null); readonly noAccess = signal(false);
  constructor() { super(); if (this.api.ready) void this.run(() => this.go()); }
  ask() { void this.run(async () => { this.email = this.email.trim().toLowerCase(); await this.api.sendCode(this.email); this.sent.set(true); }); }
  enter() { void this.run(async () => { await this.api.enterCode(this.email, this.code.trim()); await this.go(true); }); }
  finish() { void this.run(async () => { await this.api.finishSecondStep(this.second()!.factor, this.totp.trim()); await this.router.navigateByUrl('/coach'); }); }
  restart() { void this.run(async () => { await this.api.signOut(); this.sent.set(false); this.noAccess.set(false); this.code = ''; }); }
  private async go(fresh = false) {
    const me = this.api.me() ?? await this.api.load();
    if (!me) { this.noAccess.set(fresh); return; }
    if (me.role === 'member') await this.router.navigateByUrl('/today');
    else if (await this.api.hasSecondStep()) await this.router.navigateByUrl('/coach');
    else this.second.set(await this.api.secondStep());
  }
}
