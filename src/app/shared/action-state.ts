import { signal } from '@angular/core';
import { errorMessage } from '@/core/api-error';

export class ActionState {
  readonly busy = signal(false);
  readonly error = signal('');
  async run(action: () => Promise<unknown>) {
    if (this.busy()) return;
    this.busy.set(true);
    this.error.set('');
    try { await action(); }
    catch (error) { this.error.set(errorMessage(error)); }
    finally { this.busy.set(false); }
  }
}

/** Keep the original request identity while retrying an uncertain response. */
export class RequestKey {
  private fingerprint?: string;
  private key?: string;
  get(input: unknown = null) {
    const fingerprint = JSON.stringify(input);
    if (fingerprint !== this.fingerprint || !this.key) {
      this.fingerprint = fingerprint;
      this.key = crypto.randomUUID();
    }
    return this.key;
  }
  clear() { this.key = undefined; this.fingerprint = undefined; }
}
