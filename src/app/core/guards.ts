import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthState, destination, home } from './auth';
import { adminApi } from '@/features/admin/admin-api';

function workspace(admin: boolean): CanActivateFn {
  return async (_route, state) => {
    const auth = inject(AuthState);
    const router = inject(Router);
    const login = () => router.createUrlTree(['/login'], { queryParams: { next: state.url } });

    try {
      await auth.initialize();
      if (!auth.user()) return login();
      const role = await auth.role();
      if (!auth.user()) return login();
      return (role !== 'USER') === admin || router.parseUrl(home(role));
    } catch {
      if (!auth.user() && !auth.initializationFailed()) return login();
      return router.createUrlTree(['/session-unavailable'], { queryParams: { next: state.url } });
    }
  };
}

export const userGuard = workspace(false);
export const adminGuard = workspace(true);

export const auditGuard: CanActivateFn = async () => {
  const router = inject(Router);
  try { return (await adminApi.access(new AbortController().signal)).canReadAudit || router.parseUrl('/admin'); }
  catch { return router.parseUrl('/admin'); }
};

export const guestGuard: CanActivateFn = async route => {
  const auth = inject(AuthState);
  const router = inject(Router);
  try {
    await auth.initialize();
    const user = auth.user();
    if (!user) return true;
    const next = route.data['mode'] === 'oauth' ? route.queryParamMap.get('next') : null;
    return router.parseUrl(destination(user.role, next));
  } catch {
    return router.createUrlTree(['/session-unavailable']);
  }
};

