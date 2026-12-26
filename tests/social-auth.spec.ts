import type { BrowserContext } from '@playwright/test';
import { expect, test } from './isolated-browser';

const state = 'a'.repeat(43);
const issuer = 'https://login.example.test';
const user = { id: 'fixture', email: 'fixture@example.test', firstName: 'Fixture', lastName: null,
  avatarUrl: null, role: 'USER', status: 'ACTIVE' };

async function mock(context: BrowserContext, baseURL: string, initiallySignedIn = false) {
  await context.route('**/assets/runtime-config.js', route => route.fulfill({
    contentType: 'application/javascript', body: 'window.ZEP_CONFIG = { apiOrigin: location.origin };',
  }));
  let signedIn = initiallySignedIn;
  let linking = false;
  const identity = { id: 'fixture-google', signInMethod: 'Google', createdAt: '2026-12-01T00:00:00Z' };
  let conflict = false;
  const starts: unknown[] = [];
  const finishes: unknown[] = [];
  await context.route('**/api/auth/**', async route => {
    switch (new URL(route.request().url()).pathname) {
      case '/api/auth/refresh':
        return route.fulfill(signedIn ? { json: { accessToken: 'fixture-access', user } }
          : { status: 401, json: { message: 'Sign in again.', error: { code: 'UNAUTHENTICATED' } } });
      case '/api/auth/social/providers':
        return route.fulfill({ json: { providers: ['Google', 'Facebook'] } });
      case '/api/auth/social/start':
        const start = route.request().postDataJSON();
        starts.push(start);
        linking = start.link === true;
        expect(await route.request().headerValue('authorization')).toBe(linking ? 'Bearer fixture-access' : null);
        return route.fulfill({
          headers: { 'set-cookie': '__Host-zep-oauth=fixture; Path=/; HttpOnly; Secure; SameSite=None' },
          json: { authorizationUrl: issuer + '/oauth2/authorize' },
        });
      case '/api/auth/social/finish':
        expect(await route.request().headerValue('cookie')).toContain('__Host-zep-oauth=fixture');
        finishes.push(route.request().postDataJSON());
        if (conflict) return route.fulfill({ status: 409, json: {
          message: 'Sign in with your existing method, then link this provider in Settings.', error: { code: 'CONFLICT' },
        } });
        signedIn = true;
        return route.fulfill({ json: { accessToken: 'fixture-access', user, linked: linking } });
      case '/api/auth/identities':
        return route.fulfill({ json: { identities: linking ? [identity] : [] } });
      default: return route.fulfill({ status: 204 });
    }
  });
  await context.route('**/graphql', route => route.fulfill({ json: { data: { workspaceRole: 'USER' } } }));
  await context.route(issuer + '/oauth2/authorize', route => route.fulfill({
    status: 302, headers: { location: new URL('/auth/callback?state=' + state + '&code=fixture-code', baseURL).href },
  }));
  return { starts, finishes, conflict: () => { conflict = true; } };
}

test('starts social login, exchanges the callback once and opens the protected workspace', async ({ page, context, baseURL }) => {
  const calls = await mock(context, baseURL!);
  await page.goto('/login?next=/settings/identities');
  await expect(page.getByLabel('Email')).toBeVisible();
  await page.getByRole('button', { name: 'Continue with Google' }).click();
  await expect(page).toHaveURL(/\/settings\/identities$/, { timeout: 15_000 });
  await expect(page.getByRole('button', { name: 'Link Google' })).toBeEnabled();
  expect(calls.starts).toEqual([{ provider: 'Google', link: false }]);
  expect(calls.finishes).toEqual([{ state, code: 'fixture-code' }]);
});

test('links Google from a signed-in account and displays the resulting identity', async ({ page, context, baseURL }) => {
  const calls = await mock(context, baseURL!, true);
  await page.goto('/settings/identities');
  await page.getByRole('button', { name: 'Link Google' }).click();
  await expect(page.getByRole('cell', { name: 'Google', exact: true })).toBeVisible({ timeout: 15_000 });
  await expect(page).toHaveURL(/\/settings\/identities$/);
  expect(calls.starts).toEqual([{ provider: 'Google', link: true }]);
  expect(calls.finishes).toEqual([{ state, code: 'fixture-code' }]);
});

test('shows a link-required message and removes the authorization code from the URL', async ({ page, context, baseURL }) => {
  const calls = await mock(context, baseURL!);
  calls.conflict();
  await page.goto('/signup');
  await expect(page.getByRole('button', { name: 'Continue with Facebook' })).toBeVisible();
  await page.getByRole('button', { name: 'Continue with Facebook' }).click();
  await expect(page.getByRole('alert')).toContainText('Sign in with your existing method');
  await expect(page).toHaveURL(/\/auth\/callback$/);
  expect(calls.finishes).toHaveLength(1);
  await page.getByRole('link', { name: 'Go back' }).click();
  await expect(page).toHaveURL(/\/login$/);
});

test('shows both provider buttons beneath email signup and explains unavailable providers', async ({ page, context, baseURL }) => {
  await mock(context, baseURL!);
  await context.route('**/api/auth/social/providers', route => route.fulfill({ json: { providers: ['Google'] } }));
  await page.goto('/signup');
  const signup = page.getByRole('button', { name: 'Create account', exact: true });
  const google = page.getByRole('button', { name: 'Continue with Google' });
  await expect(google).toBeEnabled();
  await expect(page.getByRole('button', { name: 'Continue with Facebook' })).toBeDisabled();
  await expect(page.getByRole('status')).toContainText('Facebook sign-in is currently unavailable.');
  expect((await signup.boundingBox())!.y).toBeLessThan((await google.boundingBox())!.y);
});
