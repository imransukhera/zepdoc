import { Injectable, signal } from '@angular/core';
import { ApiError } from './api-error';
import { graphqlRequest, observeSession, refreshAccessToken, setSession, updateSessionProfile } from './graphql-client';
import { authService } from '@/features/auth/auth-service';
import type { AuthPayload, AuthUser, UserRole } from '@/types/api';

@Injectable({ providedIn: 'root' })
export class AuthState {
  readonly user = signal<AuthPayload['user'] | null>(null);
  readonly initializing = signal(true);
  readonly initializationFailed = signal(false);
  private roleRequest?: Promise<UserRole>;
  private initialized?: Promise<void>;
  private readonly channel = typeof BroadcastChannel === 'function' ? new BroadcastChannel('zep-angular-auth') : undefined;
  constructor() {
    observeSession(value => this.user.set(value?.user ?? null));
    this.channel?.addEventListener('message', event => {
      if (event.data === 'logout') setSession(null);
    });
  }
  initialize() {
    if (!this.initialized) this.initialized = this.restore();
    return this.initialized;
  }
  private async restore() {
    this.initializationFailed.set(false);
    try { await refreshAccessToken(); }
    catch (error) {
      if (!(error instanceof ApiError) || !error.authenticationFailure) {
        this.initializationFailed.set(true);
        this.initialized = undefined;
        throw error;
      }
    } finally { this.initializing.set(false); }
  }
  accept(value: AuthPayload) { setSession(value); }
  updateProfile(user: AuthUser) { updateSessionProfile(user); }
  role() {
    if (!this.roleRequest) {
      this.roleRequest = graphqlRequest<{ workspaceRole: UserRole }>('query WorkspaceRole { workspaceRole }')
        .then(data => data.workspaceRole).finally(() => { this.roleRequest = undefined; });
    }
    return this.roleRequest;
  }
  async logout() {
    await authService.logout();
    this.clearSession();
  }
  clearSession() {
    setSession(null);
    this.channel?.postMessage('logout');
  }
}
export function home(role: UserRole) { return role === 'USER' ? '/dashboard' : '/admin'; }
export function destination(role: UserRole, requested?: string | null) {
  if (!requested || !/^\/(?![\/\\])/.test(requested) || requested.includes('\\')) return home(role);
  const url = new URL(requested, location.origin);
  const root = url.pathname.split('/')[1];
  const allowed = role === 'USER' ? ['dashboard','envelopes','documents','templates','contacts','settings'] : ['admin'];
  return url.origin === location.origin && allowed.includes(root) ? url.pathname + url.search + url.hash : home(role);
}
