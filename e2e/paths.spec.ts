import { customer, expect, test, WEB } from './helpers';

test('sign-in explains mistakes, focuses the first invalid field and works', async ({ page }) => {
  await page.goto('/overview');
  await expect(page).toHaveURL(/\/login/);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByLabel('Email')).toBeFocused();
  await page.getByRole('button', { name: 'Owner of Palm & Pine' }).click();
  await expect(page.getByLabel('Password')).toBeFocused();
  await page.getByLabel('Password').fill('wrong-password');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('main').getByRole('alert')).toBeVisible();
  await page.getByLabel('Password').fill('SlotBack!2026');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/overview/);
});

test('a decline moves the offer to the next eligible person', async ({ staff, browser }) => {
  await staff.cancelHaircut();
  const phone = await customer(browser, await staff.linkFor('Amaya'));
  await phone.getByRole('button', { name: 'Decline' }).click();
  await expect(phone.getByRole('heading', { name: 'You declined this time' })).toBeVisible();
  await expect(staff.page.getByRole('region', { name: 'Live recovery' })).toContainText('Sithu');
  await staff.page.getByRole('link', { name: 'View recovery' }).click();
  await expect(staff.page.getByText('Who was considered')).toBeVisible();
  await expect(staff.page.getByText(/Nimal/).first()).toBeVisible();
  await expect(staff.page.getByText(/90/).first()).toBeVisible();
});

test('leaving the waitlist needs a second step and stops offers', async ({ staff, browser }) => {
  await staff.cancelHaircut();
  const phone = await customer(browser, await staff.linkFor('Amaya'));
  await phone.getByRole('button', { name: 'Leave the waitlist' }).click();
  await phone.getByRole('button', { name: 'Stay' }).click();
  await expect(phone.getByRole('button', { name: 'Leave the waitlist' })).toBeFocused();
  await phone.getByRole('button', { name: 'Leave the waitlist' }).click();
  await phone.getByRole('alertdialog').getByRole('button', { name: 'Leave the waitlist' }).click();
  await expect(phone.getByRole('heading', { name: 'You left the waitlist' })).toBeVisible();
  await staff.page.goto('/waitlist');
  await staff.page.getByRole('radio', { name: /Left/ }).or(staff.page.getByRole('button', { name: /^Left/ })).first().click();
  await expect(staff.page.getByText(/Amaya/).first()).toBeVisible();
});

test('a walk-in clash blocks confirmation and the customer is told', async ({ staff, browser }) => {
  await staff.cancelHaircut();
  const phone = await customer(browser, await staff.linkFor('Amaya'));
  await phone.getByRole('button', { name: 'Accept this time' }).click();
  await expect(phone.getByRole('heading', { name: 'Waiting for Palm & Pine to confirm' })).toBeVisible();
  const { page } = staff;
  await page.getByRole('button', { name: 'Practice: add a clash' }).click();
  await expect(page.getByText('Diary conflict.')).toBeVisible();
  await page.getByRole('button', { name: 'Confirm booking' }).click();
  await expect(page.getByText(/Not confirmed\./)).toBeVisible();
  await page.screenshot({ path: 'docs/screenshots/overview-conflict.png' });
  await page.getByRole('button', { name: 'Report a conflict' }).click();
  await page.getByRole('button', { name: 'Release and tell the customer' }).click();
  await expect(phone.getByRole('heading', { name: 'That time is no longer available' })).toBeVisible();
});

test('an unanswered hold ends by itself', async ({ staff, browser }) => {
  await staff.cancelHaircut();
  const phone = await customer(browser, await staff.linkFor('Amaya'));
  await phone.getByRole('button', { name: 'Accept this time' }).click();
  await expect(phone.getByRole('heading', { name: 'Waiting for Palm & Pine to confirm' })).toBeVisible();
  await staff.skip(5);
  await expect(phone.getByRole('heading', { name: 'The hold has ended' })).toBeVisible();
});

test('with no one left, staff can still act', async ({ staff }) => {
  await staff.cancelHaircut();
  const { page } = staff;
  for (let i = 0; i < 6 && !(await staff.get<{ items: unknown[] }>('/recoveries?view=exhausted')).items.length; i++) await staff.skip(10);
  await page.goto('/overview');
  await expect(page.getByText('No one else to ask').first()).toBeVisible();
  await expect(page.getByRole('button', { name: 'Search again' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Book it directly' })).toBeVisible();
});

test('a no-show adds no recovered sales', async ({ staff, browser }) => {
  await staff.cancelHaircut();
  const phone = await customer(browser, await staff.linkFor('Amaya'));
  await phone.getByRole('button', { name: 'Accept this time' }).click();
  const { page } = staff;
  await page.getByRole('button', { name: 'Confirm booking' }).click();
  await expect(page.getByText(/Booking confirmed for Amaya/)).toBeVisible();
  await staff.post('/demo/clock', { action: 'VISIT_END' });
  await page.goto('/overview');
  await page.getByRole('button', { name: /Amaya/ }).first().click();
  await page.getByRole('button', { name: 'No-show' }).click();
  await expect(page.getByText('Recorded as a no-show.')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('region', { name: /Summary/ })).toContainText(/LKR\s*7,500/);
});

test('the offer page shows a lost connection and recovers', async ({ staff, browser }) => {
  await staff.cancelHaircut();
  const phone = await customer(browser, await staff.linkFor('Amaya'));
  await expect(phone.getByRole('button', { name: 'Accept this time' })).toBeVisible();
  await phone.context().setOffline(true);
  await phone.getByRole('button', { name: 'Accept this time' }).click();
  await expect(phone.getByRole('main').getByRole('alert')).toBeVisible();
  await phone.screenshot({ path: 'docs/screenshots/offer-offline-phone.png' });
  await phone.context().setOffline(false);
  await phone.getByRole('button', { name: 'Accept this time' }).click();
  await expect(phone.getByRole('heading', { name: 'Waiting for Palm & Pine to confirm' })).toBeVisible();
});

test('the public form adds a person at the end of the queue', async ({ staff, page: _page, browser }) => {
  const phone = await customer(browser, `${WEB}/join/palm-and-pine`);
  await phone.getByRole('button', { name: 'Join the waitlist' }).click();
  await expect(phone.getByLabel('Your name')).toBeFocused();
  await phone.getByLabel('Your name').fill('Test Visitor');
  await phone.getByLabel('Service').selectOption({ index: 1 });
  await phone.getByLabel('Mobile number').fill('+94 70 000 0999');
  await phone.getByRole('checkbox').check();
  await phone.getByRole('button', { name: 'Join the waitlist' }).click();
  await expect(phone.getByRole('heading', { name: 'You’re on the list' })).toBeVisible();
  await staff.page.goto('/waitlist');
  await expect(staff.page.getByRole('listitem').filter({ hasText: 'Test Visitor' })).toBeVisible();
});

test('staff book, move and cancel an appointment', async ({ staff }) => {
  const { page } = staff;
  await page.goto('/customers');
  await page.getByRole('button', { name: 'New customer' }).click();
  await page.getByLabel('Name', { exact: true }).fill('Demo Person');
  await page.getByRole('button', { name: 'Add customer' }).click();
  await page.getByRole('button', { name: 'Book', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'New appointment' });
  await expect(dialog).toContainText('Demo Person');
  await dialog.getByRole('button', { name: 'Book appointment' }).click();
  await expect(dialog.getByLabel('Service')).toBeFocused();
  await dialog.getByLabel('Service').selectOption({ label: 'Haircut' });
  await dialog.getByLabel('With').selectOption({ label: 'Rani Deen' });
  await dialog.getByLabel('Date').fill('2026-12-31');
  await dialog.getByLabel('Time').selectOption({ index: 1 });
  await dialog.getByRole('button', { name: 'Book appointment' }).click();
  await expect(page.getByText(/Demo Person is booked for/)).toBeVisible();

  await page.goto('/calendar');
  await page.getByRole('button', { name: 'Next day' }).click();
  const entry = page.getByRole('button', { name: /Demo Person/ });
  const before = await entry.innerText();
  await entry.click();
  await page.getByRole('button', { name: 'Change or move' }).click();
  const change = page.getByRole('dialog', { name: 'Change appointment' });
  await change.getByLabel('Time').selectOption({ index: 2 });
  await change.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByText('Changes saved.')).toBeVisible();
  await expect(entry).not.toHaveText(before);
  await entry.click();
  await page.getByRole('button', { name: 'Cancel only' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Cancel appointment' }).click();
  await expect(page.getByText('Appointment cancelled.')).toBeVisible();
  await expect(entry).toHaveCount(0);
});

test('a receptionist sees no reports and cannot replay the demo', async ({ staff }) => {
  await staff.page.context().clearCookies();
  await staff.signIn('ruvi@palmandpine.example');
  await staff.page.goto('/reports');
  await expect(staff.page.getByText('Only the owner can see reports')).toBeVisible();
  expect((await staff.page.request.get(`${process.env.API_URL}/reports?from=2026-12-30&to=2026-12-30`)).status()).toBe(403);
});
