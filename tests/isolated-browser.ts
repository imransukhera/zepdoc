import { test as base } from '@playwright/test';

export { expect } from '@playwright/test';

export const test = base.extend<{ isolatedApi: void }>({
  isolatedApi: [async ({ context, baseURL }, use) => {
    const origin = new URL(baseURL!).origin;
    // App assets can load from the test server. API calls must be handled
    // by these defaults or by the scenario's own routes.
    await context.route('**/*', route => new URL(route.request().url()).origin === origin
      ? route.continue() : route.abort());
    await context.route('**/assets/runtime-config.js', route => route.fulfill({
      contentType: 'application/javascript', body: 'window.ZEP_CONFIG = { apiOrigin: location.origin };',
    }));
    await context.route('**/api/auth/**', route => route.fulfill({
      status: 401, json: { message: 'Sign in to continue.', error: { code: 'UNAUTHENTICATED' } },
    }));
    await context.route('**/api/auth/social/providers', route => route.fulfill({ json: { providers: [] } }));
    await context.route('**/graphql', route => route.fulfill({
      json: { errors: [{ message: 'Sign in to continue.', extensions: { code: 'UNAUTHENTICATED', statusCode: 401 } }] },
    }));
    await use();
  }, { auto: true }],
});
