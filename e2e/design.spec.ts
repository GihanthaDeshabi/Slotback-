import { expect, test } from './helpers';
import { inspect, settle, shot, SIZES } from './inspect';

const PAGES = ['overview', 'calendar', 'waitlist', 'recoveries', 'customers', 'reports', 'team', 'settings', 'inbox'];

for (const theme of ['light', 'dark'] as const) {
  test(`staff pages at four sizes, ${theme}`, async ({ staff }) => {
    test.setTimeout(240_000);
    const { page } = staff;
    const problems: string[] = [];
    page.on('console', (m) => { if (m.type() === 'error') problems.push(m.text()); });
    page.on('pageerror', (e) => problems.push(String(e)));
    await page.emulateMedia({ colorScheme: theme, reducedMotion: 'reduce' });
    await staff.cancelHaircut();
    await staff.skip(10); await staff.skip(2);
    for (const name of PAGES) {
      await page.setViewportSize({ width: 1440, height: 960 });
      await page.goto(`/${name}`);
      await page.waitForLoadState('networkidle');
      for (const [size, width, height] of SIZES) {
        await page.setViewportSize({ width, height });
        await settle(page);
        await page.screenshot({ path: shot(name, size, theme), fullPage: width < 500 });
        await inspect(page, `${name} at ${size}, ${theme}`);
      }
    }
    expect(problems).toEqual([]);
  });
}
