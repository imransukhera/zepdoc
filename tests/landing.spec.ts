import { expect, test } from '@playwright/test';

test.beforeEach(async ({ context }) => {
  await context.route('**/graphql', route => route.fulfill({
    status: 200,
    headers: { 'access-control-allow-origin': 'http://localhost:4200', 'access-control-allow-credentials': 'true' },
    json: { errors: [{ message: 'Authentication required', extensions: { code: 'UNAUTHENTICATED', statusCode: 401 } }] },
  }));
});

test('landing navigation, demos, pricing, FAQ, theme and code examples work', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto('/');
  await expect(page).toHaveTitle('Zep docx | Electronic signatures made simple');
  await page.setViewportSize({ width: 1280, height: 800 });
  const header = page.getByRole('banner');
  await expect(header.getByRole('link', { name: 'Try the demo' })).toHaveCount(0);
  await expect(header.getByRole('link', { name: 'Sign up' })).toHaveAttribute('href', '/signup');
  await header.getByRole('button', { name: /Solutions/ }).click();
  await page.getByRole('menuitem', { name: 'Freelancers' }).click();
  await expect(page).toHaveURL(/#freelancers$/);
  await expect(page.getByRole('tab', { name: 'Freelancers' })).toHaveAttribute('aria-selected', 'true');
  await page.getByRole('tab', { name: 'Freelancers' }).press('ArrowRight');
  await expect(page.getByRole('heading', { name: 'Simplify recurring administration.' })).toBeVisible();

  await page.getByRole('button', { name: 'Load sample PDF' }).click();
  await page.getByRole('button', { name: 'Place signature' }).click();
  await expect(page.getByRole('tabpanel', { name: 'Prepare' }).getByText('Avery Clarke · Sign here')).toBeVisible();
  await page.getByRole('tab', { name: 'Sign', exact: true }).click();
  await page.getByRole('button', { name: 'Sign sample' }).click();
  await expect(page.getByRole('tabpanel', { name: 'Sign' }).getByText('Signed', { exact: true })).toBeVisible();
  await page.getByRole('tab', { name: 'Send', exact: true }).click();
  await page.getByRole('checkbox', { name: 'Sign in order' }).uncheck();
  await expect(page.getByText('Both invitations would go out together.')).toBeVisible();
  await page.getByRole('tab', { name: 'Manage', exact: true }).click();
  await page.getByRole('tabpanel', { name: 'Manage' }).getByRole('button', { name: 'Completed' }).click();
  await expect(page.getByRole('tabpanel', { name: 'Manage' }).getByText('Studio lease')).toHaveCount(0);

  const business = page.getByRole('article', { name: 'Business', exact: true });
  await expect(business).toHaveClass(/plan-featured/);
  await expect(business.getByText('∞', { exact: true })).toBeVisible();
  await expect(business.getByText('Bulk sending')).toBeVisible();
  await expect(page.getByRole('table', { name: 'Compare Workspace plans' })).toHaveCount(0);

  await page.getByRole('button', { name: /Annual/ }).click();
  await expect(page.getByText('$48 billed annually')).toBeVisible();
  await expect(business.getByText('$144 billed annually')).toBeVisible();
  await page.getByRole('tab', { name: 'Developer API' }).click();
  await expect(page.getByText('$336 billed annually')).toBeVisible();
  await expect(page.getByRole('table', { name: 'Compare Developer API' })).toHaveCount(0);
  await expect(page.getByRole('article', { name: 'Sandbox', exact: true }).getByText('Test only')).toBeVisible();
  await expect(page.getByRole('article', { name: 'API Growth', exact: true }).getByText('$0.08 each')).toBeVisible();
  const faq = page.getByRole('region', { name: 'Frequently asked questions' });
  await expect(faq.locator('summary')).toHaveCount(5);
  const firstAnswer = faq.getByText('Zep docx is an electronic signature workspace', { exact: false });
  await expect(firstAnswer).toBeVisible();
  await faq.locator('summary').filter({ hasText: 'Do recipients need a Zep docx account?' }).press('Enter');
  await expect(firstAnswer).toBeHidden();
  await expect(faq.getByText('No. Recipients open their assigned request from the private invitation link.')).toBeVisible();
  await page.getByRole('tab', { name: 'JavaScript' }).click();
  await page.getByRole('button', { name: 'Copy code' }).click();
  await expect(page.getByText('Code copied.')).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain('YOUR_API_HOST/api/v1/envelopes?first=3');
  await faq.getByRole('link', { name: 'Read the developer guide' }).click();
  await expect(page.getByRole('heading', { name: 'Developer guide' })).toBeVisible();
  await header.getByRole('button', { name: /Switch to dark theme/ }).click();
  await page.reload();
  await expect(page.locator('html')).toHaveClass(/dark/);
  await header.getByRole('link', { name: 'Log in' }).click();
  await expect(page).toHaveURL(/\/login$/);
});

test('landing sections fit mobile through wide desktop and the drawer manages focus', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await page.goto('/');
  const industryTabs = page.getByRole('tablist', { name: 'Industry solutions' });
  expect(await industryTabs.evaluate(element => element.scrollWidth > element.clientWidth)).toBe(true);
  await industryTabs.getByRole('tab', { name: 'Human resources' }).press('End');
  await expect(industryTabs.getByRole('tab', { name: 'Software developers' })).toHaveAttribute('aria-selected', 'true');
  await expect.poll(() => industryTabs.evaluate(element => element.scrollLeft)).toBeGreaterThan(0);
  const trigger = page.getByRole('button', { name: 'Open navigation' });
  await trigger.press('Enter');
  const drawer = page.getByRole('dialog', { name: 'Site navigation' });
  await expect(drawer.getByRole('button', { name: 'Close navigation' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(drawer).toBeHidden();
  await expect(trigger).toBeFocused();
  await trigger.click();
  await expect(drawer.getByRole('link', { name: 'Log in', exact: true })).toBeVisible();
  await expect(drawer.getByRole('link', { name: 'Sign up', exact: true })).toBeVisible();
  await drawer.getByText('Developers', { exact: true }).click();
  await drawer.getByRole('link', { name: 'API pricing' }).click();
  await expect(drawer).toBeHidden();
  await expect(page).toHaveURL(/#api-pricing$/);
  await expect(page.getByRole('tab', { name: 'Developer API' })).toHaveAttribute('aria-selected', 'true');

  for (const width of [360, 390, 768, 900, 901, 1024, 1440, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth), `page at ${width}px`).toBeLessThanOrEqual(width);
    expect(await page.locator('.hero-grid').evaluate(node => node.scrollWidth <= node.clientWidth), `hero at ${width}px`).toBe(true);
    expect(await page.locator('.marketing-bar').evaluate(node => node.scrollWidth <= node.clientWidth), `header at ${width}px`).toBe(true);
    const faqBounds = await page.locator('.faq-content').boundingBox();
    const pricingBounds = await page.locator('#pricing').boundingBox();
    expect(faqBounds?.x, `FAQ alignment at ${width}px`).toBe(pricingBounds?.x);
    expect(faqBounds?.width, `FAQ width at ${width}px`).toBe(pricingBounds?.width);
  }
});
