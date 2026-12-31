import { customer, expect, test } from './helpers';

test('the full demo: cancel, offer, expire, accept, confirm, attend, report', async ({ staff, browser }) => {
  const { page } = staff;
  const shot = (name: string) => page.screenshot({ path: `docs/screenshots/${name}.png` });
  await staff.cancelHaircut();
  const panel = page.getByRole('region', { name: 'Live recovery' });
  await expect(panel).toContainText('Amaya');
  const oldLink = await staff.linkFor('Amaya');

  // Ten minutes pass. Nimal needs 90 minutes, so the offer goes to Sithu.
  await page.getByRole('button', { name: 'Skip 10 min' }).click();
  await expect(panel).toContainText('Sithu');
  await staff.skip(2);
  await expect(page.getByTestId('demo-time')).toHaveText('1:12 PM');
  await expect(panel.getByRole('timer')).toContainText('8:00');
  await shot('overview');

  // Sithu opens the offer from the demo inbox, in a new tab.
  await page.goto('/inbox');
  const popup = page.waitForEvent('popup');
  await page.getByRole('button', { name: 'Open as customer' }).first().click();
  const tab = await popup;
  await expect(tab.getByRole('heading', { name: 'A time opened up' })).toBeVisible();
  const link = tab.url();
  expect(await tab.evaluate(() => window.opener)).toBeNull();
  await tab.close();

  const phone = await customer(browser, link);
  const answers: string[] = [];
  phone.on('response', (r) => { if (r.url().includes('/api/public/')) void r.text().then((t) => answers.push(t), () => undefined); });
  await expect(phone.getByRole('heading', { name: 'A time opened up' })).toBeVisible();
  await phone.screenshot({ path: 'docs/screenshots/offer-phone.png' });
  await phone.getByRole('button', { name: 'Accept this time' }).click();
  await expect(phone.getByRole('heading', { name: 'Waiting for Palm & Pine to confirm' })).toBeVisible();
  await phone.reload();
  await expect(phone.getByRole('heading', { name: 'Waiting for Palm & Pine to confirm' })).toBeVisible();
  await expect(phone.getByText('4:00', { exact: false }).first()).toBeVisible();
  await phone.screenshot({ path: 'docs/screenshots/held-phone.png' });

  // A held time is not a booking until staff confirm it.
  await page.goto('/overview');
  await expect(panel).toContainText('Accepted, waiting for you');
  await shot('overview-held');
  await panel.getByRole('button', { name: 'Confirm booking' }).click();
  await expect(page.getByText(/Booking confirmed for Sithu/)).toBeVisible();
  await expect(phone.getByRole('heading', { name: 'You’re booked' })).toBeVisible();
  await phone.screenshot({ path: 'docs/screenshots/confirmed-phone.png' });
  await expect(page.getByRole('region', { name: /Summary/ })).toContainText(/LKR\s*7,500/);

  // Old links explain themselves and can no longer act.
  const late = await customer(browser, oldLink);
  await expect(late.getByRole('heading', { name: 'This offer has expired' })).toBeVisible();
  await expect(late.getByRole('button', { name: 'Accept this time' })).toHaveCount(0);
  const reused = await customer(browser, link);
  await expect(reused.getByRole('heading', { name: 'This link has been used' })).toBeVisible();

  await page.getByRole('button', { name: 'More clock controls' }).click();
  await page.getByRole('button', { name: /Jump to visit end/ }).click();
  await expect(page.getByTestId('demo-time')).toHaveText('4:45 PM');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: /Sithu/ }).first().click();
  await page.getByRole('button', { name: 'Attended and paid' }).click();
  await expect(page.getByText('Recorded as attended and paid.')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('region', { name: /Summary/ })).toContainText(/LKR\s*10,500/);

  // Public answers never carry anyone else's details.
  const all = answers.join('\n');
  expect(answers.length).toBeGreaterThan(2);
  for (const name of ['Ishan', 'Cooray', 'Amaya', 'Nimal', 'Maya', 'palmandpine.example']) expect(all).not.toContain(name);
});
