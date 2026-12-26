import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { ApiError, errorMessage } from '@/core/api-error';
import { AuthState, destination } from '@/core/auth';
import { accountClient } from '@/core/graphql-client';
import type { AuthPayload } from '@/types/api';
import { socialReturnKey } from './social-auth';

@Component({
  standalone: true,
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './auth-page.scss',
  template: `
    <section class="auth-card" aria-labelledby="social-heading" [attr.aria-busy]="!error()">
      <header><h1 id="social-heading">{{ error() ? 'Social sign-in was interrupted' : 'Completing sign-in' }}</h1></header>
      @if (error(); as message) {
        <div class="auth-error" role="alert"><p>{{ message }}</p></div>
        <a class="auth-back-link" [routerLink]="back()">Go back</a>
      } @else {
        <p role="status">Verifying your sign-in with the provider.</p>
      }
    </section>
  `,
})
export class SocialCallback {
  private readonly router = inject(Router);
  private readonly auth = inject(AuthState);
  private readonly pending = new AbortController();
  protected readonly error = signal('');
  protected readonly back = signal('/login');

  constructor() {
    inject(DestroyRef).onDestroy(() => this.pending.abort());
    const params = inject(ActivatedRoute).snapshot.queryParamMap;
    history.replaceState(history.state, '', location.pathname);
    let requested: string | null = null;
    try {
      requested = sessionStorage.getItem(socialReturnKey);
      sessionStorage.removeItem(socialReturnKey);
    } catch { /* The workspace is the default return destination. */ }
    if (requested === '/settings/identities') this.back.set(requested);
    void this.complete(params.get('state'), params.has('error') ? null : params.get('code'), requested);
  }

  private async complete(state: string | null, code: string | null, requested: string | null) {
    const signal = this.pending.signal;
    try {
      if (!state || !/^[A-Za-z0-9_-]{43}$/.test(state)) throw new ApiError('Start social sign-in again.');
      const request = async () => (await accountClient.post<AuthPayload & { linked: boolean }>(
        'api/auth/social/finish', { state, ...(code ? { code } : {}) }, { signal },
      )).data;
      const payload = navigator.locks
        ? await navigator.locks.request('zep-angular-auth-refresh', { signal }, request) : await request();
      if (signal.aborted) return;
      this.auth.accept(payload);
      await this.router.navigateByUrl(destination(payload.user.role, payload.linked ? '/settings/identities' : requested),
        { replaceUrl: true });
    } catch (error) {
      if (signal.aborted) return;
      this.error.set(!code && state ? 'Sign-in was canceled or the provider could not complete it. Try signing in again.' : errorMessage(error));
    }
  }
}
