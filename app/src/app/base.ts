import { Directive, inject, signal } from '@angular/core';
import { Api } from './api';
@Directive()
export abstract class Page {
  readonly api = inject(Api);
  readonly busy = signal(false); readonly error = signal(''); readonly note = signal('');
  // Every action goes through here, so a failure is always shown and buttons cannot be double-tapped.
  async run(work: () => Promise<unknown>, done = '') {
    if (this.busy()) return; this.busy.set(true); this.error.set(''); this.note.set('');
    try { await work(); this.note.set(done); } catch (e) { this.error.set(e instanceof Error ? e.message : 'Something went wrong.'); } finally { this.busy.set(false); }
  }
}
