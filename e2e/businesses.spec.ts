import type { Browser, Page } from '@playwright/test';
import { API, customer, expect, Staff, test as base, WEB } from './helpers';

/**
 * Five fictional businesses, worked through the interface only: the owner, a staff member and the
 * customer each have a browser context of their own. The titles carry the manual case IDs.
 */
const BUSINESSES = [
  { id: 'A', name: 'Palm & Pine', slug: 'palm-and-pine', type: 'Salon or barber', owner: 'maya@palmandpine.example', staff: 'ruvi@palmandpine.example' },
  { id: 'B', name: 'Coast Movement', slug: 'coast-movement', type: 'Physiotherapy (scheduling only)', owner: 'isla@coastmovement.example', staff: 'remy@coastmovement.example' },
  { id: 'C', name: 'Bright Path', slug: 'bright-path', type: 'Private lessons', owner: 'nadia@brightpath.example', staff: 'eli@brightpath.example' },
  { id: 'D', name: 'Harbour Auto', slug: 'harbour-auto', type: 'Vehicle service', owner: 'gwen@harbourauto.example', staff: 'caleb@harbourauto.example' },
  { id: 'E', name: 'Bay Dental', slug: 'bay-dental', type: 'Dental (scheduling only)', owner: 'orla@baydental.example', staff: 'tomas@baydental.example' },
] as const;
type Business = (typeof BUSINESSES)[number];
const PASSWORD = 'SlotBack!2026';
const TODAY = '2026-12-30';

/** Evidence for the guides is refreshed only on request, so a normal run changes no tracked file. */
const capture = async (page: Page, name: string) => { if (process.env.CAPTURE) await page.screenshot({ path: `SlotBack-Academy/Screenshots/${name}.png` }); };

const test = base.extend<{ open: (email: string) => Promise<Staff> }>({
  open: async ({ browser }, use) => {
    const contexts: { close: () => Promise<void> }[] = [];
    await use(async (email) => {
      const context = await browser.newContext({ baseURL: WEB, viewport: { width: 1440, height: 960 }, locale: 'en-GB', timezoneId: 'Europe/London' });
      contexts.push(context);
      const staff = new Staff(await context.newPage());
      await staff.signIn(email);
      return staff;
    });
    for (const context of contexts) await context.close();
  },
});

/** Everything the other four can see: diary, messages, clock, waitlist and money. */
async function others(open: (email: string) => Promise<Staff>, not: Business) {
  const rest = await Promise.all(BUSINESSES.filter((b) => b !== not).map(async (b) => ({ b, staff: await open(b.owner) })));
  return async () => JSON.stringify(await Promise.all(rest.map(async ({ b, staff }) => [b.name, ...(await Promise.all([
    `/calendar?from=${TODAY}&to=2027-01-06`, '/demo/inbox', '/demo/clock', '/waitlist?pageSize=100', '/recoveries?pageSize=100', '/customers?pageSize=100', `/reports?from=2026-12-01&to=2027-01-06`,
  ].map((path) => staff.get(path))))])));
}
const sales = async (page: Page) => {
  const text = await page.getByRole('region', { name: /Summary/ }).innerText();
  return Number(/LKR\s*([\d,.]+)/.exec(text)![1]!.replaceAll(',', ''));
};
const start = async (page: Page) => { await page.goto('/overview'); await expect(page.getByRole('region', { name: /Summary/ })).toBeVisible(); };

/** Opens the newest message for this person from the inbox and hands the address to a separate phone. */
async function answer(staffPage: Page, browser: Browser, name: string) {
  await staffPage.goto('/inbox');
  const row = staffPage.getByRole('listitem').filter({ hasText: name }).first();
  await expect(row).toContainText('Captured, not sent');
  const popup = staffPage.waitForEvent('popup');
  await row.getByRole('button', { name: 'Open as customer' }).click();
  const tab = await popup;
  await tab.waitForURL(/\/offer#/);
  const link = tab.url();
  await tab.close();
  const phone = await customer(browser, link);
  expect(await phone.context().cookies()).toEqual([]);
  await expect(phone.getByRole('heading', { name: 'A time opened up' })).toBeVisible();
  return phone;
}
async function cancelFromCalendar(page: Page, person: string) {
  await page.goto('/calendar');
  await page.getByRole('button', { name: new RegExp(person) }).first().click();
  await page.getByRole('button', { name: 'Cancel & find a replacement' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Cancel & find a replacement' }).click();
  await expect(page.getByText('SlotBack is asking the waitlist now.')).toBeVisible();
}
async function acceptAndReload(phone: Page, business: string) {
  await phone.getByRole('button', { name: 'Accept this time' }).click();
  const waiting = phone.getByRole('heading', { name: `Waiting for ${business} to confirm` });
  await expect(waiting).toBeVisible();
  await phone.reload();
  await expect(waiting).toBeVisible();
}
/** Confirms as staff, jumps to the end of the visit and records the outcome. */
async function confirm(page: Page, person: string) {
  await page.goto('/overview');
  await page.getByRole('region', { name: 'Live recovery' }).getByRole('button', { name: 'Confirm booking' }).click();
  await expect(page.getByText(new RegExp(`Booking confirmed for ${person.split(' ')[0]}`))).toBeVisible();
}
async function record(page: Page, person: string, outcome: 'Attended and paid' | 'No-show') {
  await page.getByRole('button', { name: 'More clock controls' }).click();
  await page.getByRole('button', { name: /Jump to visit end/ }).click();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: new RegExp(person) }).first().click();
  await page.getByRole('button', { name: outcome, exact: true }).click();
  await expect(page.getByText(outcome === 'No-show' ? 'Recorded as a no-show.' : 'Recorded as attended and paid.')).toBeVisible();
  // The question is gone, so it cannot be answered twice from the screen.
  await expect(page.getByRole('button', { name: outcome, exact: true })).toHaveCount(0);
  await page.keyboard.press('Escape');
}

test.setTimeout(90_000);

for (const b of BUSINESSES) {
  test(`BUS-${b.id}1 ${b.name}: own service, own booking, public form, recovery and payment`, async ({ page, open, browser }) => {
    const owner = new Staff(page);
    const elsewhere = await others(open, b);
    const before = await elsewhere();

    // 1. Sign in through the form, look at the settings, add a service and a provider.
    await page.goto('/login');
    await capture(page, 'login');
    await page.getByRole('button', { name: `Owner of ${b.name}` }).click();
    await page.getByLabel('Password').fill(PASSWORD);
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page).toHaveURL(/\/overview/);
    await start(page);
    const opening = await sales(page);
    await capture(page, `${b.id}-overview`);
    await page.goto('/settings');
    await expect(page.getByLabel('Business name')).toHaveValue(b.name);
    await expect(page.getByLabel('Type of business').locator('option:checked')).toHaveText(b.type);
    await page.getByLabel('Time to reply to an offer, minutes').fill('12');
    await page.getByRole('button', { name: 'Save settings' }).click();
    await expect(page.getByText('Settings saved.')).toBeVisible();
    await capture(page, `${b.id}-settings`);
    await page.goto('/team');
    await page.getByRole('button', { name: 'Add service' }).click();
    const service = page.getByRole('dialog', { name: 'New service' });
    await service.getByLabel('Name').fill('Practice session');
    await service.getByLabel('Minutes', { exact: true }).fill('45');
    await service.getByLabel('Price, LKR').fill('1250.50');
    await service.getByRole('button', { name: 'Save service' }).click();
    await expect(page.getByText('Service saved.')).toBeVisible();
    await page.getByRole('button', { name: 'Add person' }).click();
    const person = page.getByRole('dialog', { name: 'New team member' });
    await person.getByLabel('Name').fill('Noa Winter');
    for (const box of await person.getByRole('group', { name: 'Services' }).getByRole('checkbox').all()) await box.uncheck();
    await person.getByRole('checkbox', { name: 'Practice session' }).check();
    await person.getByRole('button', { name: 'Save team member' }).click();
    await expect(page.getByText('Team member saved.')).toBeVisible();
    await capture(page, `${b.id}-team`);

    // 2. A new customer with a booking, and a different person on the public form.
    await page.goto('/calendar');
    await page.getByRole('button', { name: 'New appointment' }).click();
    const form = page.getByRole('dialog', { name: 'New appointment' });
    await form.getByLabel('Customer').fill('Setup Person');
    await form.getByRole('button', { name: /Add “Setup Person”/ }).click();
    await form.getByLabel(/Phone for Setup Person/).press('Enter');
    await form.getByLabel('Service').selectOption({ label: 'Practice session' });
    await form.getByLabel('With').selectOption({ label: 'Noa Winter' });
    await form.getByLabel('Time').selectOption({ label: '4:30 pm' });
    await form.getByRole('button', { name: 'Book appointment' }).click();
    await expect(page.getByText(/Setup Person is booked for/)).toBeVisible();
    const visitor = await customer(browser, `${WEB}/join/${b.slug}`);
    await visitor.getByLabel('Your name').fill('Door Visitor');
    await visitor.getByLabel('Service').selectOption({ label: 'Practice session, 45 min' });
    await visitor.getByLabel('Mobile number').fill('+94 70 000 0777');
    await visitor.getByRole('checkbox').check();
    await capture(visitor, `${b.id}-join`);
    await visitor.getByRole('button', { name: 'Join the waitlist' }).click();
    await expect(visitor.getByRole('heading', { name: 'You’re on the list' })).toBeVisible();

    // 3. A staff member cancels. Everyone else waits for another service, so the visitor is asked.
    const desk = await open(b.staff);
    await cancelFromCalendar(desk.page, 'Setup Person');
    await desk.page.goto('/overview');
    await desk.page.getByRole('link', { name: 'View recovery' }).click();
    const considered = desk.page.locator('section, div').filter({ has: desk.page.getByRole('heading', { name: 'Who was considered' }) }).last();
    await expect(considered.getByText(/Door Visitor/)).toContainText('Offered');
    await expect(considered.getByText(/Is waiting for/).first()).toBeVisible();
    await expect(desk.page.getByText('Simulated message: kept on this computer, not sent.')).toBeVisible();
    await capture(desk.page, `${b.id}-considered`);

    // 4. The customer answers from another browser; staff confirm.
    const phone = await answer(desk.page, browser, 'Door Visitor');
    await capture(desk.page, `${b.id}-inbox`);
    await capture(phone, `${b.id}-offer`);
    await expect(phone.getByText(b.name).first()).toBeVisible();
    await acceptAndReload(phone, b.name);
    await capture(phone, `${b.id}-held`);
    await confirm(desk.page, 'Door Visitor');
    await expect(phone.getByRole('heading', { name: 'You’re booked' })).toBeVisible();

    // 5. Paid attendance adds exactly the price, once.
    await start(page);
    expect(await sales(page)).toBe(opening);
    await record(page, 'Door Visitor', 'Attended and paid');
    await expect.poll(() => sales(page)).toBeCloseTo(opening + 1250.5, 2);
    await owner.signIn(b.owner);
    const { items } = await owner.get<{ items: { replacement: { appointmentId: string } | null }[] }>('/recoveries');
    const appointmentId = (await owner.get<{ replacement: { appointmentId: string } }>(`/recoveries/${(items as unknown as { id: string }[])[0]!.id}`)).replacement.appointmentId;
    await owner.post(`/appointments/${appointmentId}/outcome`, { outcome: 'ATTENDED', paid: true });
    await start(page);
    expect(await sales(page)).toBeCloseTo(opening + 1250.5, 2);
    await capture(page, `${b.id}-paid`);

    // 6. Nobody else noticed anything. Then replay this workspace from the menu.
    expect(await elsewhere()).toBe(before);
    await page.getByRole('button', { name: 'More clock controls' }).click();
    await page.getByRole('button', { name: 'Replay this workspace…' }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Reset this workspace' }).click();
    await expect(page.getByText(/Everything is back at/)).toBeVisible();
    await expect.poll(() => sales(page)).toBe(opening);
    expect(await elsewhere()).toBe(before);
  });
}

test('BUS-B2 Coast Movement: lunch and the cleanup buffer decide the free times', async ({ open, browser }) => {
  const owner = await open('isla@coastmovement.example');
  await owner.reset();
  const { page } = owner;
  await page.goto('/calendar');
  await page.getByRole('button', { name: 'New appointment' }).click();
  const form = page.getByRole('dialog', { name: 'New appointment' });
  await form.getByLabel('Customer').fill('Dana');
  await form.getByRole('button', { name: /Dana Whitlow/ }).click();
  await form.getByLabel('Service').selectOption({ label: 'Physiotherapy appointment' });
  await form.getByLabel('With').selectOption({ label: 'Tarin Vale' });
  const time = form.getByLabel('Time');
  await expect(time.locator('option')).toHaveText(['Choose a time', '10:45 am', '3:15 pm', '3:30 pm', '3:45 pm']);
  await time.selectOption({ label: '10:45 am' });
  await capture(page, 'B-free-times');
  await form.getByRole('button', { name: 'Book appointment' }).click();
  await expect(page.getByText(/Dana Whitlow is booked for/)).toBeVisible();
  await capture(page, 'B-calendar');
  await cancelFromCalendar(page, 'Owen Hale');
  await acceptAndReload(await answer(page, browser, 'Sanjay Brook'), 'Coast Movement');
  await confirm(page, 'Sanjay Brook');
  await record(page, 'Sanjay Brook', 'Attended and paid');
  await expect.poll(() => sales(page)).toBe(4500);
});

test('BUS-C2 Bright Path: changing one preference changes who can be asked', async ({ open, browser }) => {
  const owner = await open('nadia@brightpath.example');
  await owner.reset();
  const { page } = owner;
  await cancelFromCalendar(page, 'Hugo Penn');
  await page.goto('/overview');
  await page.getByRole('link', { name: 'View recovery' }).click();
  await expect(page.getByText('Only wants Leona Marsh').first()).toBeVisible();
  await capture(page, 'C-preference');
  const theo = await answer(page, browser, 'Theo Ahlgren');
  // Noor would now take either tutor. The place in the queue stays, so Noor is next.
  await page.goto('/waitlist');
  await page.getByRole('button', { name: 'Edit Noor Castell' }).click();
  await page.getByRole('dialog').getByLabel('With').selectOption({ label: 'Anyone' });
  await page.getByRole('dialog').getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByText('Waitlist entry saved.')).toBeVisible();
  await theo.getByRole('button', { name: 'Decline' }).click();
  await expect(theo.getByRole('heading', { name: 'You declined this time' })).toBeVisible();
  await acceptAndReload(await answer(page, browser, 'Noor Castell'), 'Bright Path');
  await confirm(page, 'Noor Castell');
  await record(page, 'Noor Castell', 'Attended and paid');
  await expect.poll(() => sales(page)).toBe(2500);
});

test('BUS-D2 Harbour Auto: a clash blocks the booking until staff resolve it', async ({ open, browser }) => {
  const owner = await open('gwen@harbourauto.example');
  await owner.reset();
  const { page } = owner;
  await cancelFromCalendar(page, 'Silas Brandt');
  await acceptAndReload(await answer(page, browser, 'Freya Nolan'), 'Harbour Auto');
  await page.goto('/overview');
  await page.getByRole('button', { name: 'Practice: add a clash' }).click();
  await expect(page.getByText('Diary conflict.')).toBeVisible();
  await page.getByRole('button', { name: 'Confirm booking' }).click();
  await expect(page.getByText(/Not confirmed\./)).toBeVisible();
  await capture(page, 'D-conflict');
  // The other job moved away: staff free the time, then the same hold can be confirmed.
  await page.goto('/calendar');
  await page.getByRole('button', { name: 'Block time' }).click();
  await page.getByRole('button', { name: /^Remove Other work/ }).click();
  await expect(page.getByText('The time is free again.')).toBeVisible();
  await page.keyboard.press('Escape');
  await confirm(page, 'Freya Nolan');
  // The technician cannot be booked twice at 2:00 pm.
  await page.getByRole('button', { name: 'New appointment' }).click();
  const form = page.getByRole('dialog', { name: 'New appointment' });
  await form.getByLabel('Service').selectOption({ label: 'Vehicle inspection' });
  await form.getByLabel('With').selectOption({ label: 'Ravi Stone' });
  await expect(form.getByLabel('Time').locator('option', { hasText: '3:00 pm' })).toHaveCount(1);
  await expect(form.getByLabel('Time').locator('option', { hasText: /^(1:15|1:30|1:45|2:00|2:15|2:30|2:45) pm/ })).toHaveCount(0);
  await form.getByRole('button', { name: 'Cancel' }).click();
  await record(page, 'Freya Nolan', 'Attended and paid');
  await expect.poll(() => sales(page)).toBe(5000);
});

test('BUS-E2 Bay Dental: a decline, then paid attendance against a no-show', async ({ open, browser }) => {
  const owner = await open('orla@baydental.example');
  const { page } = owner;
  for (const [outcome, total] of [['Attended and paid', 3500], ['No-show', 0]] as const) {
    await owner.reset();
    await cancelFromCalendar(page, 'Greta Voss');
    const first = await answer(page, browser, 'Zadie Holt');
    await first.getByRole('button', { name: 'Decline' }).click();
    await expect(first.getByRole('heading', { name: 'You declined this time' })).toBeVisible();
    await acceptAndReload(await answer(page, browser, 'Lina Farrow'), 'Bay Dental');
    await confirm(page, 'Lina Farrow');
    await record(page, 'Lina Farrow', outcome);
    await expect.poll(() => sales(page)).toBe(total);
    await capture(page, `E-${outcome === 'No-show' ? 'no-show' : 'paid-3500'}`);
  }
});

test('SES-03 signing in to another business in a second tab replaces the first tab', async ({ open }) => {
  const maya = await open('maya@palmandpine.example');
  await start(maya.page);
  const second = await maya.page.context().newPage();
  await second.goto('/login');
  await second.getByRole('button', { name: 'Owner of Bay Dental' }).click();
  await second.getByLabel('Password').fill(PASSWORD);
  await second.getByRole('button', { name: 'Sign in' }).click();
  await expect(second).toHaveURL(/\/overview/);
  await expect(maya.page.getByText('Bay Dental').first()).toBeVisible();
  await expect(maya.page.getByText('Palm & Pine')).toHaveCount(0);
  // Signing out in one tab ends both.
  await second.getByRole('button', { name: /Orla Pike/ }).first().click();
  await second.getByRole('menuitem', { name: 'Sign out' }).or(second.getByRole('button', { name: 'Sign out' })).first().click();
  await expect(second).toHaveURL(/\/login/);
  await expect(maya.page).toHaveURL(/\/login/);
});

test('ONB-01 a new business starts empty, in its own currency and hours', async ({ page }) => {
  await page.goto('/register');
  await page.getByLabel('Business name').fill('Cedar Music Room');
  await page.getByLabel('Type of business').selectOption({ label: 'Private lessons' });
  await page.getByLabel('Town or city').fill('Kuwait City');
  await page.getByLabel('Currency').selectOption('KWD');
  await page.getByLabel('Time zone').selectOption('Asia/Kuwait');
  await page.getByLabel('Your name').fill('Robin Cedar');
  await page.getByLabel('Email').fill(`robin.${Date.now()}@cedar.example`);
  await page.getByLabel(/^Password/).fill('a-long-practice-password');
  await capture(page, 'register');
  await page.getByRole('button', { name: 'Create business' }).click();
  await expect(page).toHaveURL(/\/team/);
  await capture(page, 'new-business-team');
  // A suggestion fills the form; nothing exists until it is saved.
  await page.getByRole('button', { name: 'Lesson, 45 min' }).click();
  const service = page.getByRole('dialog', { name: 'New service' });
  await expect(service.getByLabel('Name')).toHaveValue('Lesson');
  await service.getByLabel('Price, KWD').fill('7.1255');
  await service.getByRole('button', { name: 'Save service' }).click();
  await expect(service.getByText('Use up to 3 decimals.')).toBeVisible();
  await service.getByLabel('Price, KWD').fill('7.125');
  await service.getByRole('button', { name: 'Save service' }).click();
  await expect(page.getByText('KWD 7.125')).toBeVisible();
  // A split shift: a break between two periods.
  await page.getByRole('button', { name: 'Add person' }).click();
  const person = page.getByRole('dialog', { name: 'New team member' });
  await person.getByLabel('Name').fill('Robin Cedar');
  await person.getByLabel('Monday end').fill('12:00');
  await person.getByRole('button', { name: 'Monday: Add a period after a break' }).click();
  await person.getByLabel('Monday, period 2 start').fill('11:00');
  await person.getByRole('button', { name: 'Save team member' }).click();
  await expect(person.getByText('Leave a break between two working periods on the same day.')).toBeVisible();
  await person.getByLabel('Monday, period 2 start').fill('13:00');
  await person.getByLabel('Monday, period 2 end').fill('17:00');
  await capture(page, 'split-shift');
  await person.getByRole('button', { name: 'Save team member' }).click();
  await expect(page.getByText(/Mon, 9:00 am to 12:00 pm and 1:00 pm to 5:00 pm/)).toBeVisible();
  for (const [path, empty] of [['/waitlist', 'The waitlist is empty'], ['/recoveries', /No/]] as const) {
    await page.goto(path);
    await expect(page.getByText(empty).first()).toBeVisible();
  }
  await page.goto('/inbox');
  await expect(page.getByText('Only in a practice workspace')).toBeVisible();
  expect((await page.request.get(`${API}/demo/inbox`)).status()).toBe(403);
});
