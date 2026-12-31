import { customer, expect, test } from './helpers';
import { inspect, settle, shot, SIZES } from './inspect';

for (const theme of ['light', 'dark'] as const) {
  test(`drawer and customer pages, ${theme}`, async ({ staff, browser }) => {
    test.setTimeout(120_000);
    const { page } = staff;
    await page.emulateMedia({ colorScheme: theme, reducedMotion: 'reduce' });
    await page.goto('/calendar');
    await page.waitForLoadState('networkidle');
    for (const [size, width, height] of SIZES) {
      await page.setViewportSize({ width, height });
      await settle(page);
      await page.getByRole('button', { name: /Ishan Cooray/ }).first().click();
      await expect(page.getByRole('button', { name: 'Cancel & find a replacement' })).toBeVisible();
      await page.screenshot({ path: shot('drawer', size, theme) });
      await inspect(page, `drawer at ${size}, ${theme}`);
      await page.keyboard.press('Escape');
    }
    await page.setViewportSize({ width: 1440, height: 960 });
    await staff.cancelHaircut();
    await staff.skip(10); await staff.skip(2);
    const phone = await customer(browser, await staff.linkFor('Sithu'), theme);
    const all = async (name: string) => { for (const [size, width, height] of SIZES) { await phone.setViewportSize({ width, height }); await phone.screenshot({ path: shot(name, size, theme) }); await inspect(phone, `${name} at ${size}, ${theme}`); } };
    await expect(phone.getByRole('heading', { name: 'A time opened up' })).toBeVisible();
    await all('offer');
    await phone.getByRole('button', { name: 'Accept this time' }).click();
    await expect(phone.getByRole('heading', { name: 'Waiting for Palm & Pine to confirm' })).toBeVisible();
    await all('held');
    await page.getByRole('button', { name: 'Confirm booking' }).click();
    await expect(phone.getByRole('heading', { name: 'You’re booked' })).toBeVisible();
    await all('confirmed');
    const expired = await customer(browser, await staff.linkFor('Amaya'), theme);
    await expect(expired.getByRole('heading', { name: 'This offer has expired' })).toBeVisible();
    await expired.screenshot({ path: shot('expired', '390', theme) });
    await inspect(expired, `expired, ${theme}`);
  });
}
