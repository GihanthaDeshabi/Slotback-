// node SlotBack-Academy/Tools/capture.mjs   Needs "npm run practice" in another terminal.
// Replays Palm & Pine, works case SAL-1600 in real browsers and writes what was observed:
// QA/trace-SAL-1600.md, QA/endpoints.md and Screenshots/. IDs become aliases and tokens are never written.
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from '@playwright/test';
import { ensureDb } from '../../scripts/db.mjs';
import { query, withDatabase } from '../../scripts/lib.mjs';
import { dir, read, root } from './lib.mjs';

const WEB = `http://localhost:${process.env.PRACTICE_WEB_PORT || 3200}`;
const API = `http://localhost:${process.env.PRACTICE_API_PORT || 4200}`;
const url = withDatabase((await ensureDb()).DATABASE_URL, 'slotback_practice');
const { password } = JSON.parse(read(path.join(root, '.local/practice.json')));
const sql = async (text, params) => (await query(url, text, params)).rows;

const aliases = new Map();
const kinds = {};
const alias = (id, kind = 'id') => { if (!aliases.has(id)) { kinds[kind] = (kinds[kind] ?? 0) + 1; aliases.set(id, `${kind}-${kinds[kind]}`); } return aliases.get(id); };
const clean = (value) => JSON.stringify(value).replace(/[0-9a-f]{8}-[0-9a-f-]{27}/g, (id) => alias(id)).replace(/"(receipt|csrfToken|password|token)":"[^"]*"/g, '"$1":"<hidden>"').replace(/#[\w-]{20,}/g, '#<hidden>');

const out = [];
const step = (title) => out.push(`\n## ${title}\n`);
const requests = [];
function listen(page, who) {
  page.on('response', async (response) => {
    const request = response.request();
    const address = new URL(response.url());
    if (!address.pathname.startsWith('/api/') || (request.method() === 'GET' && !/receipt|offer/.test(address.pathname)) || request.method() === 'OPTIONS') return;
    const body = await response.text().catch(() => '');
    let shown = body;
    try { shown = clean(JSON.parse(body)); } catch { /* not JSON */ }
    requests.push({ who, line: `${request.method()} ${clean(address.pathname).slice(1, -1)}`, payload: request.postData() ? clean(JSON.parse(request.postData())) : '', status: response.status(), answer: shown.slice(0, 230) });
  });
}
const flush = async () => { await new Promise((r) => setTimeout(r, 400)); if (requests.length) out.push('| Who | Request | Payload | Status | Answer (start) |\n|---|---|---|---|---|', ...requests.splice(0).map((r) => `| ${r.who} | \`${r.line}\` | ${r.payload ? `\`${r.payload}\`` : '–'} | ${r.status} | \`${r.answer.replaceAll('|', '/')}\` |`)); };

let appointmentId;
async function rows(label) {
  const [a] = await sql('SELECT status, version, "paidMinor" FROM "Appointment" WHERE id = $1', [appointmentId]);
  const openings = await sql('SELECT id, status FROM "Opening" WHERE "originalAppointmentId" = $1', [appointmentId]);
  const o = openings[0]?.id;
  const many = async (text) => (o ? sql(text, [o]) : []);
  const offers = await many('SELECT c.name, x.status FROM "Offer" x JOIN "Customer" c ON c.id = x."customerId" WHERE x."openingId" = $1 ORDER BY x."sentAt"');
  const holds = await many('SELECT status FROM "Hold" WHERE "openingId" = $1');
  const mail = await many('SELECT kind, status, "sentAt" FROM "Delivery" WHERE "openingId" = $1 ORDER BY "createdAt", kind');
  const replacement = await many('SELECT status, source, "paidMinor" FROM "Appointment" WHERE "openingId" = $1');
  const reservation = await sql('SELECT r.kind, c.name FROM "Reservation" r JOIN "Customer" c ON c.id = r."customerId" JOIN "Appointment" a ON a.id = $1 WHERE r."staffId" = a."staffId" AND r."startsAt" = a."startsAt"', [appointmentId]);
  const [money] = await sql(`SELECT coalesce(sum(a."paidMinor"), 0)::int AS total FROM "Appointment" a JOIN "Business" b ON b.id = a."businessId" WHERE b.slug = 'palm-and-pine' AND a.source = 'RECOVERY' AND a.status = 'COMPLETED' AND (a."startsAt" AT TIME ZONE b.timezone)::date = '2026-12-30'`);
  out.push(`\n**Rows ${label}**\n`, '| Table | Observed |\n|---|---|',
    `| Appointment (original) | ${a.status}, version ${a.version} |`, `| Opening | ${openings[0]?.status ?? 'none'} |`, `| Offer | ${offers.map((x) => `${x.name.split(' ')[0]} ${x.status}`).join(', ') || 'none'} |`,
    `| Hold | ${holds.map((x) => x.status).join(', ') || 'none'} |`, `| Reservation, Anu Silva at 4:00 pm | ${reservation.map((x) => `${x.kind} for ${x.name.split(' ')[0]}`).join(', ') || 'none'} |`,
    `| Delivery | ${mail.map((x) => `${x.kind} ${x.status}${x.sentAt ? ' with sentAt' : ''}`).join(', ') || 'none'} |`, `| Appointment (replacement) | ${replacement.map((x) => `${x.status}, ${x.source}, paidMinor ${x.paidMinor ?? 'empty'}`).join(', ') || 'none'} |`, `| Paid recovered visits that day | ${money.total} minor units |`, '');
}

const browser = await chromium.launch();
try {
  const desk = await (await browser.newContext({ viewport: { width: 1440, height: 960 }, locale: 'en-GB' })).newPage();
  const shot = (page, name) => page.screenshot({ path: path.join(dir('Screenshots'), `${name}.png`) });
  await desk.goto(`${WEB}/login`);
  await desk.getByText('Practice workspaces').waitFor(); await shot(desk, 'login');
  await desk.getByRole('button', { name: 'Owner of Palm & Pine' }).click();
  await desk.getByLabel('Password').fill(password);
  await desk.getByRole('button', { name: 'Sign in' }).click();
  await desk.waitForURL(/overview/);
  await desk.getByRole('button', { name: 'More clock controls' }).click();
  await desk.getByRole('button', { name: 'Replay this workspace…' }).click();
  await desk.getByRole('alertdialog').getByRole('button', { name: 'Reset this workspace' }).click();
  await desk.getByText(/Everything is back at/).waitFor();
  [{ id: appointmentId }] = await sql(`SELECT a.id FROM "Appointment" a JOIN "Customer" c ON c.id = a."customerId" JOIN "Business" b ON b.id = a."businessId" WHERE b.slug = 'palm-and-pine' AND c.name = 'Ishan Cooray' AND a.status = 'BOOKED'`);
  alias(appointmentId, 'visit-original');
  listen(desk, 'Staff');

  step('1. Before'); await rows('before');
  step('2. Staff cancel the 4:00 pm haircut');
  await desk.getByRole('button', { name: /4:00 – 4:45 pm with Anu/ }).first().click();
  await desk.getByRole('button', { name: 'Cancel & find a replacement' }).click();
  await desk.getByRole('alertdialog').waitFor();
  await shot(desk, 'A-cancel-dialog');
  await desk.getByRole('alertdialog').getByRole('button', { name: 'Cancel & find a replacement' }).click();
  await desk.getByText('SlotBack is asking the waitlist now.').waitFor();
  const [opening] = await sql('SELECT id FROM "Opening" WHERE "originalAppointmentId" = $1', [appointmentId]);
  alias(opening.id, 'opening');
  await flush(); await rows('after the cancellation');
  await shot(desk, 'A-offer-amaya');
  step('3. Ten minutes pass');
  await desk.getByRole('button', { name: 'Skip 10 min' }).click();
  await desk.getByRole('region', { name: 'Live recovery' }).getByText('Sithu', { exact: false }).first().waitFor();
  await flush(); await rows('after the first offer expired');
  const decisions = await sql('SELECT c.name, d.offered, d.code, d.reason FROM "CandidateDecision" d JOIN "WaitlistEntry" w ON w.id = d."entryId" JOIN "Customer" c ON c.id = w."customerId" WHERE d."openingId" = $1 ORDER BY w."joinedAt"', [opening.id]);
  out.push('**Decisions, in queue order**\n', '| Person | Offered | Code | Reason |\n|---|---|---|---|', ...decisions.map((d) => `| ${d.name} | ${d.offered ? 'yes' : 'no'} | ${d.code} | ${d.reason} |`));
  await desk.getByRole('link', { name: 'View recovery' }).click();
  await desk.getByText('Who was considered').waitFor(); await desk.waitForTimeout(400); await shot(desk, 'A-decisions');
  step('4. The customer accepts');
  await desk.goto(`${WEB}/inbox`); await desk.getByText('Captured, not sent').first().waitFor(); await shot(desk, 'A-inbox-two');
  const popup = desk.waitForEvent('popup');
  await desk.getByRole('button', { name: 'Open as customer' }).first().click();
  const tab = await popup; await tab.waitForURL(/offer#/); const link = tab.url(); await tab.close();
  const phone = await (await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })).newPage();
  listen(phone, 'Customer');
  await phone.goto(link); await phone.getByRole('button', { name: 'Accept this time' }).waitFor(); await shot(phone, 'A-phone-offer');
  await phone.getByRole('button', { name: 'Accept this time' }).click();
  await phone.getByRole('heading', { name: /Waiting for/ }).waitFor(); await phone.reload(); await phone.getByRole('heading', { name: /Waiting for/ }).waitFor(); await shot(phone, 'A-phone-held');
  await flush(); await rows('while the time is held');
  step('5. Staff confirm');
  await desk.goto(`${WEB}/overview`); await desk.getByRole('button', { name: 'Confirm booking' }).waitFor(); await shot(desk, 'A-held');
  await desk.getByRole('button', { name: 'Confirm booking' }).click(); await desk.getByText(/Booking confirmed for/).waitFor();
  await phone.getByRole('heading', { name: 'You’re booked' }).waitFor(); await shot(phone, 'A-phone-booked');
  await flush(); await rows('after the confirmation');
  step('6. Attended and paid');
  await desk.getByRole('button', { name: 'More clock controls' }).click(); await desk.getByRole('button', { name: /Jump to visit end/ }).click(); await desk.keyboard.press('Escape');
  await desk.getByRole('button', { name: /Sithu/ }).first().click(); await desk.getByRole('button', { name: 'Attended and paid' }).waitFor(); await shot(desk, 'A-outcome');
  await desk.getByRole('button', { name: 'Attended and paid' }).click(); await desk.getByText('Recorded as attended and paid.').waitFor(); await desk.keyboard.press('Escape');
  await flush(); await rows('after the payment'); await shot(desk, 'A-paid-10500');
  await desk.goto(`${WEB}/reports`); await desk.getByText('Attended recovery rate').waitFor(); await desk.waitForTimeout(500); await shot(desk, 'A-report');
  fs.writeFileSync(path.join(dir('QA'), 'trace-SAL-1600.md'), `# Observed trace of case SAL-1600\n\nWritten by \`SlotBack-Academy/Tools/capture.mjs\` on ${new Date().toISOString().slice(0, 10)} from a real run of the practice app. Only changes and the customer's own reads are listed. IDs are aliases; tokens are hidden.\n${out.join('\n')}\n`);

  // The other four walkthroughs, each in browsers of its own.
  const walk = async (id, business, cancel, run) => {
    const context = await browser.newContext({ viewport: { width: 1440, height: 960 }, locale: 'en-GB' });
    const page = await context.newPage();
    const act = {
      snap: (name, target = page) => shot(target, `${id}-${name}`),
      open: async (route, text) => { await page.goto(`${WEB}${route}`); await page.getByText(text).first().waitFor(); await page.waitForTimeout(300); },
      considered: async (name) => { await act.open('/overview', 'Live recovery'); await page.getByRole('link', { name: 'View recovery' }).click(); await page.getByText('Who was considered').waitFor(); await page.waitForTimeout(300); await act.snap(name); },
      customer: async (name) => {
        await act.open('/inbox', 'Captured, not sent');
        const popup = page.waitForEvent('popup');
        await page.getByRole('listitem').filter({ hasText: name }).first().getByRole('button', { name: 'Open as customer' }).click();
        const tab = await popup; await tab.waitForURL(/offer#/); const link = tab.url(); await tab.close();
        const phone = await (await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })).newPage();
        await phone.goto(link); await phone.getByRole('button', { name: 'Accept this time' }).waitFor(); return phone;
      },
      accept: async (name) => { const phone = await act.customer(name); await phone.getByRole('button', { name: 'Accept this time' }).click(); await phone.getByRole('heading', { name: /Waiting for/ }).waitFor(); return phone; },
      pay: async (name) => {
        await act.open('/overview', 'Live recovery'); await page.getByRole('button', { name: 'Confirm booking' }).click(); await page.getByText(/Booking confirmed for/).waitFor();
        await page.getByRole('button', { name: 'More clock controls' }).click(); await page.getByRole('button', { name: /Jump to visit end/ }).click(); await page.keyboard.press('Escape');
        await page.getByRole('button', { name }).first().click(); await page.getByRole('button', { name: 'Attended and paid' }).click(); await page.getByText('Recorded as attended and paid.').waitFor(); await page.keyboard.press('Escape'); await page.waitForTimeout(400);
      },
    };
    await page.goto(`${WEB}/login`); await page.getByRole('button', { name: `Owner of ${business}` }).click(); await page.getByLabel('Password').fill(password); await page.getByRole('button', { name: 'Sign in' }).click(); await page.waitForURL(/overview/);
    await page.getByRole('button', { name: 'More clock controls' }).click(); await page.getByRole('button', { name: 'Replay this workspace…' }).click(); await page.getByRole('alertdialog').getByRole('button', { name: 'Reset this workspace' }).click(); await page.getByText(/Everything is back at/).waitFor();
    await act.open('/team', 'Add service'); await act.snap('team');
    await act.open('/settings', 'Business and offers'); await act.snap('settings');
    await act.open('/overview', 'Day schedule'); await act.snap('overview');
    await page.getByRole('button', { name: new RegExp(cancel) }).first().click(); await page.getByRole('button', { name: 'Cancel & find a replacement' }).click(); await page.getByRole('alertdialog').getByRole('button', { name: 'Cancel & find a replacement' }).click(); await page.getByText('SlotBack is asking the waitlist now.').waitFor();
    await run(act, page);
    await context.close();
  };
  await desk.goto(`${WEB}/overview`); await desk.getByRole('button', { name: 'More clock controls' }).click(); await desk.getByRole('button', { name: 'Replay this workspace…' }).click(); await desk.getByRole('alertdialog').getByRole('button', { name: 'Reset this workspace' }).click(); await desk.getByText(/Everything is back at/).waitFor();
  await desk.goto(`${WEB}/settings`); await desk.getByText('Business and offers').waitFor(); await desk.waitForTimeout(300); await shot(desk, 'A-settings');
  await desk.goto(`${WEB}/team`); await desk.getByText('Add service').waitFor(); await desk.waitForTimeout(300); await shot(desk, 'A-team');
  await desk.goto(`${WEB}/overview`); await desk.getByText('Day schedule').waitFor(); await desk.waitForTimeout(400); await shot(desk, 'A-overview');
  await Promise.all([
    walk('B', 'Coast Movement', 'Owen Hale', async (act) => { await act.considered('considered'); await act.accept('Sanjay'); await act.pay(/Sanjay/); await act.snap('paid'); }),
    walk('C', 'Bright Path', 'Hugo Penn', async (act) => { await act.considered('considered'); }),
    walk('D', 'Harbour Auto', 'Silas Brandt', async (act) => { await act.considered('considered'); await act.accept('Freya'); await act.pay(/Freya/); await act.snap('paid'); }),
    walk('E', 'Bay Dental', 'Greta Voss', async (act) => {
      const zadie = await act.customer('Zadie'); await zadie.getByRole('button', { name: 'Decline' }).click(); await zadie.getByText('You declined this time').waitFor();
      await act.considered('considered'); const lina = await act.accept('Lina'); await act.snap('held', lina);
    }),
  ]);

  // The endpoint list comes from the running API's own OpenAPI document.
  const doc = await (await fetch(`${API}/api/docs-json`)).json();
  await desk.goto(`${API}/api/docs`); await desk.locator('.opblock').first().waitFor(); await shot(desk, 'swagger');
  const list = Object.entries(doc.paths).flatMap(([route, methods]) => Object.entries(methods).map(([method, op]) => `| ${op.tags?.[0] ?? 'Health'} | ${method.toUpperCase()} | \`${route}\` | ${op.requestBody ? `\`${op.requestBody.content['application/json'].schema.$ref.split('/').pop()}\`` : '–'} |`)).sort();
  fs.writeFileSync(path.join(dir('QA'), 'endpoints.md'), `# Endpoints\n\n${list.length} endpoints, read from \`/api/docs-json\` of the running API.\n\n| Module | Method | Path | Body |\n|---|---|---|---|\n${list.join('\n')}\n`);
  console.log(`Trace, ${list.length} endpoints and screenshots written.`);
} finally { await browser.close(); }
