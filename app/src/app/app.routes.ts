import { inject } from '@angular/core'; import { Router, type CanActivateFn, type Routes } from '@angular/router';
import { Api } from './api';
// These guards only choose the right screen. The database rules are what protect the data.
const allow = (role: 'member' | 'coach'): CanActivateFn => async () => {
  const api = inject(Api), router = inject(Router), me = api.me() ?? await api.load().catch(() => null);
  return me?.role === role && (role === 'member' || await api.hasSecondStep()) ? true : router.parseUrl('/login');
};
const member = [allow('member')], coach = [allow('coach')];
export const routes: Routes = [
  { path: 'login', loadComponent: () => import('./login').then(m => m.Login) },
  { path: 'today', canActivate: member, loadComponent: () => import('./member').then(m => m.Today) },
  { path: 'progress', canActivate: member, loadComponent: () => import('./member').then(m => m.Progress) },
  { path: 'food', canActivate: member, loadComponent: () => import('./food').then(m => m.Food) },
  { path: 'sessions', canActivate: member, loadComponent: () => import('./sessions').then(m => m.Sessions) },
  { path: 'account', canActivate: member, loadComponent: () => import('./member').then(m => m.Account) },
  { path: 'coach', pathMatch: 'full', canActivate: coach, loadComponent: () => import('./coach').then(m => m.CoachToday) },
  { path: 'coach/drafts', canActivate: coach, loadComponent: () => import('./coach').then(m => m.Drafts) },
  { path: 'coach/sessions', canActivate: coach, loadComponent: () => import('./sessions').then(m => m.Slots) },
  { path: 'coach/videos', canActivate: coach, loadComponent: () => import('./coach').then(m => m.Videos) },
  { path: 'coach/members', canActivate: coach, loadComponent: () => import('./coach').then(m => m.Members) },
  { path: 'coach/members/:id', canActivate: coach, loadComponent: () => import('./coach').then(m => m.Member) },
  { path: '**', redirectTo: 'login' },
];
