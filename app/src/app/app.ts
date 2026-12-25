import { Component, inject } from '@angular/core'; import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { Api } from './api';
@Component({ selector: 'app-root', imports: [RouterOutlet, RouterLink, RouterLinkActive], template: `
<header><div class="brand"><img src="icon.svg" alt="">Strong Years Club</div>
  @if (api.me(); as me) { <nav aria-label="Main">@for (l of me.role === 'coach' ? coach : member; track l[0]) { <a [routerLink]="l[0]" routerLinkActive="on" [routerLinkActiveOptions]="{ exact: l[0] === '/coach' }">{{ l[1] }}</a> }</nav><button (click)="out()">Log out</button> }</header>
<router-outlet />` })
export class App {
  readonly api = inject(Api); private readonly router = inject(Router);
  readonly member = [['/today', 'Today'], ['/food', 'Food'], ['/progress', 'Progress'], ['/sessions', 'Sessions'], ['/account', 'Account']]; readonly coach = [['/coach', 'Today'], ['/coach/drafts', 'Notes'], ['/coach/members', 'Members'], ['/coach/sessions', 'Sessions'], ['/coach/videos', 'Videos']];
  async out() { await this.api.signOut(); await this.router.navigateByUrl('/login'); }
}
