import { expect, test } from './isolated-browser';

const viewports = [
  { width: 320, height: 700 },
  { width: 390, height: 844 },
  { width: 768, height: 900 },
  { width: 1024, height: 768 },
  { width: 1440, height: 900 },
];

for (const viewport of viewports) {
  test(`public and auth pages fit a ${viewport.width}px viewport`, async ({ page }) => {
    await page.setViewportSize(viewport);

    for (const path of ['/', '/login', '/signup', '/forgot-password']) {
      await page.goto(path);
      await expect(page.locator('body')).toBeVisible();

      const size = await page.evaluate(() => ({
        documentWidth: document.documentElement.scrollWidth,
        viewportWidth: document.documentElement.clientWidth,
      }));

      expect(
        size.documentWidth,
        `${path} has horizontal overflow at ${viewport.width}px`,
      ).toBeLessThanOrEqual(size.viewportWidth);

      const overflow = await page.evaluate(() =>
        [...document.querySelectorAll<HTMLElement>('main *, header *, footer *')]
          .filter((element) => {
            const rect = element.getBoundingClientRect();
            const style = getComputedStyle(element);
            const scrollRegion = element.parentElement?.closest('.table-region, pre, [role=tablist].scroll-on-mobile');
            if (scrollRegion) {
              const region = scrollRegion.getBoundingClientRect();
              const overflow = getComputedStyle(scrollRegion).overflowX;
              if (region.width > 0 && region.left >= -1 && region.right <= document.documentElement.clientWidth + 1 &&
                  (overflow === 'auto' || overflow === 'scroll')) return false;
            }
            return style.position !== 'fixed'
              && rect.width > 0
              && (rect.left < -1 || rect.right > document.documentElement.clientWidth + 1);
          })
          .slice(0, 8)
          .map((element) => ({
            tag: element.tagName,
            className: element.className,
            left: Math.round(element.getBoundingClientRect().left),
            right: Math.round(element.getBoundingClientRect().right),
          })),
      );

      expect(
        overflow,
        `${path} has out-of-viewport content at ${viewport.width}px`,
      ).toEqual([]);
    }
  });
}
