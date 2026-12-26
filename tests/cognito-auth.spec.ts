import type { BrowserContext } from '@playwright/test';
import { expect, test } from './isolated-browser';

const email = 'fixture@example.test';
const password = 'FixturePassword!1';
const user = { id: 'fixture', email, firstName: 'Fixture', lastName: null, avatarUrl: null,
  role: 'USER', status: 'ACTIVE', emailVerifiedAt: '2026-12-01T00:00:00Z' };
const session = { accessToken: 'fixture-access', user };

type Call = { action: string; input: Record<string, unknown> };

async function restAuth(context: BrowserContext, initialSession = false, throttled = false) {
  let signedIn = initialSession;
  const calls: Call[] = [];
  await context.route('**/api/auth/**', async route => {
    const request = route.request();
    const action = new URL(request.url()).pathname.split('/').at(-1)!;
    if (action === 'providers') return route.fulfill({ json: { providers: [] } });
    expect(request.method()).toBe('POST');
    expect(request.headers()['content-type']).toContain('application/json');
    calls.push({ action, input: request.postDataJSON() });
    if (action === 'refresh') return route.fulfill(signedIn ? { json: session }
      : { status: 401, json: { message: 'Sign in to continue.', error: { code: 'UNAUTHENTICATED' } } });
    if (action === 'signup' && throttled) return route.fulfill({ status: 429, json: {
      message: 'Too many attempts.', error: { code: 'TOO_MANY_REQUESTS', details: { retryAfterSeconds: 784 } },
    } });
    if (action === 'login') return route.fulfill({ status: 202, json: { challenge: 'SOFTWARE_TOKEN_MFA' } });
    if (action === 'respond-to-challenge') {
      signedIn = true;
      return route.fulfill({ json: session });
    }
    if (action === 'logout') {
      expect(await request.headerValue('authorization')).toBe('Bearer fixture-access');
      signedIn = false;
    }
    return route.fulfill({ status: ['signup', 'forgot-password', 'resend-confirmation'].includes(action) ? 202 : 204 });
  });
  await context.route('**/graphql', route => route.fulfill({
    json: { data: { workspaceRole: 'USER', myEnvelopeDashboard: { total: 0, issued: 0, completed: 0, templateCount: 0, statuses: [], days: [] } } },
  }));
  return calls;
}

test('native account entry uses Cognito REST contracts for verification and MFA', async ({ page, context }) => {
  const calls = await restAuth(context);
  await page.goto('/signup');
  await page.getByLabel('First name').fill('Fixture');
  await page.getByLabel('Email', { exact: true }).fill(email);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByLabel('Confirm password').fill(password);
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByRole('heading', { name: 'Verify email' })).toBeVisible();
  await page.getByRole('button', { name: 'Resend code' }).click();
  await expect(page.getByRole('status')).toHaveText('If another code can be delivered, it will arrive shortly.');
  await page.getByLabel('Verification code').fill('123456');
  await page.getByRole('button', { name: 'Verify code' }).click();
  await expect(page.getByRole('heading', { name: 'Log in' })).toBeVisible();
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page.getByRole('heading', { name: 'Verify authenticator code' })).toBeVisible();
  await page.getByLabel('Verification code').fill('654321');
  await page.getByRole('button', { name: 'Verify code' }).click();
  await expect(page).toHaveURL(/\/dashboard$/, { timeout: 15_000 });
  expect(calls.filter(({ action }) => action !== 'refresh')).toEqual([
    { action: 'signup', input: { email, password, firstName: 'Fixture', lastName: '' } },
    { action: 'resend-confirmation', input: { email } },
    { action: 'confirm-signup', input: { email, code: '123456' } },
    { action: 'login', input: { email, password } },
    { action: 'respond-to-challenge', input: { code: '654321' } },
  ]);
});

test('signup presents the API retry interval without losing the entered email', async ({ page, context }) => {
  await restAuth(context, false, true);
  await page.goto('/signup');
  await page.getByLabel('First name').fill('Fixture');
  await page.getByLabel('Email', { exact: true }).fill(email);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByLabel('Confirm password').fill(password);
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByRole('alert')).toHaveText('Too many attempts. Try again in 14 minutes.');
  await expect(page.getByLabel('Email', { exact: true })).toHaveValue(email);
});

test('settings recovery can resend a code, rejects malformed input and returns to login after reset', async ({ page, context }) => {
  const calls = await restAuth(context, true);
  await page.goto('/settings/security/recover');
  const form = page.getByRole('form', { name: 'Recover password' });
  await expect(form.getByText('Recovery email ' + email)).toBeVisible();
  await form.getByRole('button', { name: 'Send recovery code' }).click();
  await expect(form.getByLabel('Recovery code')).toBeVisible();
  await form.getByRole('button', { name: 'Send recovery code' }).click();
  await expect.poll(() => calls.filter(({ action }) => action === 'forgot-password').length).toBe(2);
  await form.getByLabel('Recovery code').fill('12345');
  await form.getByLabel('New password', { exact: true }).fill(password);
  await form.getByLabel('Confirm new password').fill(password);
  await form.getByRole('button', { name: 'Reset password' }).click();
  await expect(page.getByRole('alert')).toContainText('Enter the six-digit code.');
  expect(calls.some(({ action }) => action === 'reset-password')).toBe(false);
  await form.getByLabel('Recovery code').fill('123456');
  await form.getByRole('button', { name: 'Reset password' }).click();
  await expect(page).toHaveURL(/\/login$/);
  expect(calls.filter(({ action }) => ['reset-password', 'logout'].includes(action))).toEqual([
    { action: 'reset-password', input: { email, password, code: '123456' } },
    { action: 'logout', input: {} },
  ]);
});
