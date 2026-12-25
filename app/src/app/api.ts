import { Injectable, computed, signal } from '@angular/core';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { State } from './planner';

export type Plan = 'basic' | 'premium' | 'pro';
export type Profile = { id: string; name: string; role: 'member' | 'coach'; plan: Plan; status: 'active' | 'paused' | 'left'; started_on: string; ai_consent: boolean };
export type Item = { id: number; member_id: string; name: string; sets: number; reps: string; kg: number | null; position: number; workout: number; video_id?: number | null };
export type Kind = 'group' | 'one_to_one' | 'call';
export type OpenSession = { id: number; kind: Kind; title: string; starts_at: string; minutes: number; places_left: number; booked: boolean; link: string | null };
export type Slot = { id: number; kind: Kind; title: string; starts_at: string; minutes: number; capacity: number; min_plan: Plan; cancelled: boolean; link: string | null; booked: string[] };
export const KINDS: Record<Kind, string> = { group: 'Group session', one_to_one: 'One-to-one session', call: 'Private call' };
export type Payment = { id: number; amount_paise: number; purpose: string; covers_until: string; method: 'razorpay' | 'upi' | 'bank' | 'cash'; status: 'pending' | 'paid' | 'cancelled' | 'expired'; link_url: string | null; paid_at: string | null; created_at: string };
export const rupees = (paise: number) => '₹' + (paise / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 });
export type Video = { id: number; title: string; path: string; min_plan: Plan };
export type Day = { energy: number | null; habits: string[] };
export type Alert = { urgency: number; kind: 'pain' | 'quiet' | 'draft' | 'delete' | 'renew' | 'food'; member_id: string; name: string; detail: string; ref: number | null };
export type Draft = { id: number; member_id: string; body: string; week_start: string; kind: 'weekly' | 'quiet' | 'meal'; meal_id: number | null };
export type Meal = { id: number; member_id: string; day: string; slot: 'breakfast' | 'lunch' | 'dinner' | 'snack'; body: string; coach_note: string | null };
export type Message = { id: number; body: string; created_at: string };
export type Second = { step: 'enrol' | 'code'; factor: string; qr?: string; secret?: string };

declare global { interface Window { SYC?: { url: string; key: string } } }

export const today = (back = 0) => { const d = new Date(); d.setDate(d.getDate() - back); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

@Injectable({ providedIn: 'root' })
export class Api {
  readonly ready = !!window.SYC?.url && !!window.SYC?.key;
  readonly me = signal<Profile | null>(null);
  readonly isCoach = computed(() => this.me()?.role === 'coach');
  private readonly db: SupabaseClient = this.ready ? createClient(window.SYC!.url, window.SYC!.key) : null!;

  // ---- sign-in ----
  async sendCode(email: string) {
    const { error } = await this.db.auth.signInWithOtp({ email, options: { shouldCreateUser: false } });
    // Do not reveal whether an email is a member. Only real delivery problems are shown.
    if (error && error.code !== 'otp_disabled' && error.code !== 'user_not_found' && error.code !== 'signup_disabled') throw new Error(error.status === 429 ? 'Please wait a minute, then ask for a new code.' : 'We could not send the code. Please try again.');
  }
  async enterCode(email: string, token: string) {
    const { error } = await this.db.auth.verifyOtp({ email, token, type: 'email' });
    if (error) throw new Error('That code is wrong or has expired.');
    return this.load();
  }
  async load(): Promise<Profile | null> {
    if (!this.ready) return null;
    const { data } = await this.db.auth.getSession();
    if (!data.session) { this.me.set(null); return null; }
    const row = this.take(await this.db.from('profiles').select('*').eq('id', data.session.user.id).maybeSingle()) as Profile | null;
    this.me.set(row); return row;
  }
  async signOut() { await this.db.auth.signOut(); this.me.set(null); }

  // ---- second sign-in step, for coaches ----
  async hasSecondStep() { const { data } = await this.db.auth.mfa.getAuthenticatorAssuranceLevel(); return data?.currentLevel === 'aal2'; }
  async secondStep(): Promise<Second> {
    const { data, error } = await this.db.auth.mfa.listFactors(); if (error) throw error;
    if (data.totp.length) return { step: 'code', factor: data.totp[0].id };
    for (const f of data.all) if (f.status === 'unverified') await this.db.auth.mfa.unenroll({ factorId: f.id });
    const e = await this.db.auth.mfa.enroll({ factorType: 'totp', friendlyName: 'Phone' }); if (e.error) throw e.error;
    return { step: 'enrol', factor: e.data.id, qr: e.data.totp.qr_code, secret: e.data.totp.secret };
  }
  async finishSecondStep(factorId: string, code: string) { const { error } = await this.db.auth.mfa.challengeAndVerify({ factorId, code }); if (error) throw new Error('That code did not match. Use the newest one.'); }

  // ---- member ----
  items = async (member: string) => this.take(await this.db.from('plan_items').select('*').eq('member_id', member).eq('active', true).order('workout').order('position').order('id')) as Item[];
  async sets(day: string): Promise<Record<number, number>> { const r = this.take(await this.db.from('workout_logs').select('item_id,sets_done').eq('member_id', this.me()!.id).eq('day', day)) as { item_id: number; sets_done: number }[]; return Object.fromEntries(r.map(x => [x.item_id, x.sets_done])); }
  async day(day: string): Promise<Day> { return (this.take(await this.db.from('day_logs').select('energy,habits').eq('member_id', this.me()!.id).eq('day', day).maybeSingle()) as Day | null) ?? { energy: null, habits: [] }; }
  saveSets = async (day: string, item_id: number, sets_done: number) => this.take(await this.db.from('workout_logs').upsert({ member_id: this.me()!.id, day, item_id, sets_done }));
  saveDay = async (day: string, d: Day) => this.take(await this.db.from('day_logs').upsert({ member_id: this.me()!.id, day, ...d }));
  reportPain = async (area: string) => this.take(await this.db.from('pain_reports').insert({ member_id: this.me()!.id, area }));
  openPain = async (member: string) => (this.take(await this.db.from('pain_reports').select('area').eq('member_id', member).is('closed_at', null)) as { area: string }[]).map(x => x.area);
  messages = async (member: string) => this.take(await this.db.from('messages').select('id,body,created_at').eq('member_id', member).order('created_at', { ascending: false }).limit(30)) as Message[];
  async weekStates(from: string, to: string) { const r = this.take(await this.db.from('week_days').select('day,state').eq('member_id', this.me()!.id).gte('day', from).lte('day', to)) as { day: string; state: State }[]; return Object.fromEntries(r.map(x => [x.day, x.state])) as Record<string, State>; }
  saveState = async (day: string, state: State) => this.take(await this.db.from('week_days').upsert({ member_id: this.me()!.id, day, state }));
  weekLogs = async (from: string) => this.take(await this.db.from('workout_logs').select('day,item_id').eq('member_id', this.me()!.id).gte('day', from).gt('sets_done', 0)) as { day: string; item_id: number }[];
  async workoutDays(member: string, since: string) { const r = this.take(await this.db.from('workout_logs').select('day').eq('member_id', member).gte('day', since).gt('sets_done', 0)) as { day: string }[]; return new Set(r.map(x => x.day)); }
  myData = async () => this.take(await this.db.rpc('my_data')) as object;
  deletionAsked = async () => (this.take(await this.db.from('data_requests').select('created_at').eq('member_id', this.me()!.id).maybeSingle()) as { created_at: string } | null)?.created_at ?? null;
  askDeletion = async () => this.take(await this.db.rpc('ask_deletion'));
  cancelDeletion = async () => this.take(await this.db.rpc('cancel_deletion'));
  // Videos: the list holds only what this person may watch, and a link works for one hour.
  videos = async () => this.take(await this.db.from('videos').select('id,title,path,min_plan').order('title')) as Video[];
  async videoLink(path: string) { const { data, error } = await this.db.storage.from('videos').createSignedUrl(path, 3600); if (error || !data) throw new Error('The video did not load. Check your connection and try again.'); return data.signedUrl; }
  openSessions = async () => this.take(await this.db.rpc('open_sessions')) as OpenSession[];
  async book(session: number) { const { error } = await this.db.rpc('book_session', { session }); if (error) throw new Error(/filled up|no longer on|already started|plan does not include/.test(error.message) ? error.message : 'The booking did not go through. Check your connection and try again.'); }
  async unbook(session: number) { const { error } = await this.db.rpc('cancel_booking', { session }); if (error) throw new Error(/already started/.test(error.message) ? error.message : 'The cancellation did not go through. Check your connection and try again.'); }
  payments = async (member: string) => this.take(await this.db.from('payments').select('id,amount_paise,purpose,covers_until,method,status,link_url,paid_at,created_at').eq('member_id', member).order('created_at', { ascending: false })) as Payment[];
  meals = async (member: string, since: string) => this.take(await this.db.from('meals').select('id,member_id,day,slot,body,coach_note').eq('member_id', member).gte('day', since).order('day', { ascending: false }).order('id', { ascending: false })) as Meal[];
  addMeal = async (day: string, slot: string, body: string) => this.take(await this.db.from('meals').insert({ member_id: this.me()!.id, day, slot, body }));
  removeMeal = async (id: number) => this.take(await this.db.from('meals').delete().eq('id', id));
  async setAi(granted: boolean) { this.take(await this.db.rpc('set_ai_consent', { granted })); await this.load(); }

  // ---- coach ----
  alerts = async () => this.take(await this.db.rpc('coach_today')) as Alert[];
  members = async () => this.take(await this.db.from('profiles').select('*').eq('role', 'member').order('name')) as Profile[];
  drafts = async () => this.take(await this.db.from('ai_drafts').select('id,member_id,body,week_start,kind,meal_id').eq('status', 'pending').order('created_at')) as Draft[];
  review = async (draft: number, approve: boolean, final_body: string) => this.take(await this.db.rpc('review_draft', { draft, approve, final_body }));
  async draftQuiet(member: string) { const { error } = await this.db.rpc('draft_quiet', { member }); if (error) throw new Error(/already written|warning sign|not active/.test(error.message) ? error.message : 'The check-in was not written. Check your connection and try again.'); }
  closePain = async (report: number) => this.take(await this.db.rpc('close_pain', { report }));
  updateMember = async (id: string, change: Partial<Pick<Profile, 'plan' | 'status'>>) => this.take(await this.db.from('profiles').update(change).eq('id', id));
  addItem = async (x: Omit<Item, 'id'>) => this.take(await this.db.from('plan_items').insert(x));
  removeItem = async (id: number) => this.take(await this.db.from('plan_items').update({ active: false }).eq('id', id));
  note = async (id: string) => (this.take(await this.db.from('coach_notes').select('body').eq('member_id', id).maybeSingle()) as { body: string } | null)?.body ?? '';
  saveNote = async (member_id: string, body: string) => this.take(await this.db.from('coach_notes').upsert({ member_id, body, updated_at: new Date().toISOString() }));
  send = async (member_id: string, body: string) => this.take(await this.db.from('messages').insert({ member_id, body }));
  invite = (x: { name: string; email: string; plan: string }) => this.call('invite-member', x);
  async addVideo(file: File, title: string, min_plan: Plan) {
    if (file.type !== 'video/mp4' || file.size > 200 * 1024 * 1024) throw new Error('Choose an MP4 video under 200 MB, like the ones the photo tool makes.');
    const path = `${title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'video'}-${Math.random().toString(36).slice(2, 8)}.mp4`;
    const up = await this.db.storage.from('videos').upload(path, file, { contentType: 'video/mp4' }); if (up.error) throw new Error('The upload did not finish. Check your connection and try again.');
    const { error } = await this.db.from('videos').insert({ title: title.trim(), path, min_plan });
    if (error) { await this.db.storage.from('videos').remove([path]); throw new Error('The video was not saved. Please try again.'); }
  }
  async removeVideo(v: Video) { this.take(await this.db.from('videos').delete().eq('id', v.id)); await this.db.storage.from('videos').remove([v.path]); }
  slots = async () => this.take(await this.db.rpc('coach_sessions')) as Slot[];
  async openSlot(x: { session_kind: Kind; session_title: string; starts: string; length_minutes: number; places: number; plan_needed: Plan; link: string }) {
    const { error } = await this.db.rpc('open_session', x); if (error) throw new Error(/future/.test(error.message) ? error.message : /check constraint/.test(error.message) ? 'Check the details: one-to-one sessions and calls have 1 place, and the link must start with https://.' : 'The session was not saved. Check your connection and try again.'); }
  cancelSlot = async (session: number) => this.take(await this.db.rpc('cancel_session', { session }));
  async recordPayment(x: { member: string; rupees: number; paid_by: string; about: string; until: string }) { const { error } = await this.db.rpc('record_payment', x); if (error) throw new Error(/UPI, bank|Choose a member/.test(error.message) ? error.message : 'The payment was not saved. Check the amount and date, then try again.'); }
  paymentLink = (x: { member: string; rupees: number; purpose: string; until: string }) => this.call('create-payment-link', x) as Promise<{ url: string }>;
  recentMeals = async (since: string) => this.take(await this.db.from('meals').select('id,member_id,day,slot,body,coach_note').gte('day', since)) as Meal[];
  mealNote = async (meal: number, note: string) => this.take(await this.db.rpc('set_meal_note', { meal, note }));
  closeFood = async (flag: number) => this.take(await this.db.rpc('close_food_flag', { flag }));
  makeMealDrafts = () => this.call('meal-drafts', {}) as Promise<{ made: number; skipped: number; failed: number }>;
  deleteMember = (member: string) => this.call('delete-member', { member });
  makeDrafts = () => this.call('weekly-drafts', {}) as Promise<{ made: number; skipped: number; failed: number }>;

  private async call(name: string, body: object): Promise<any> {
    const { data, error } = await this.db.functions.invoke(name, { body });
    if (error) { const why = await error.context?.json?.().catch(() => null); throw new Error(why?.error ?? 'That did not work. Please try again.'); }
    return data;
  }
  private take(r: { data?: unknown; error: { message: string } | null }): unknown { if (r.error) { console.error(r.error.message); throw new Error('That was not saved or loaded. Check your connection and try again.'); } return r.data; }
}
