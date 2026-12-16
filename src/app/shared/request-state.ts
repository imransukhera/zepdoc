import { DestroyRef, inject, signal } from '@angular/core';
import { errorMessage } from '@/core/api-error';

export class RequestState<T> {
  readonly data = signal<T | undefined>(undefined);
  readonly loading = signal(false);
  readonly error = signal('');
  private controller?: AbortController;
  private readonly destroy = inject(DestroyRef);

  constructor() { this.destroy.onDestroy(() => this.cancel()); }

  cancel() { this.controller?.abort(); }

  async load(fetch: (signal: AbortSignal) => Promise<T>) {
    this.controller?.abort();
    const controller = new AbortController();
    this.controller = controller;
    this.loading.set(true);
    this.error.set('');
    try {
      const value = await fetch(controller.signal);
      if (!controller.signal.aborted) this.data.set(value);
    } catch (error) {
      if (!controller.signal.aborted) this.error.set(errorMessage(error));
    } finally {
      if (!controller.signal.aborted) this.loading.set(false);
    }
  }
}
