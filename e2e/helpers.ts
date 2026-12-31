import { expect, test as base, type Browser, type BrowserContext, type Page } from '@playwright/test';

export const WEB = process.env.WEB_URL ?? 'http://localhost:3100';
export const API = process.env.API_URL ?? 'http://localhost:4100/api';
const PASSWORD = 'SlotBack!2026';

/** The staff member's own browser. Signs in through the API; the sign-in form has its own test. */
export class Staff {
  private csrf = '';
  constructor(readonly page: Page) {}
  private headers = () => ({ origin: WEB, 'x-csrf-token': this.csrf });
  async signIn(email = 'maya@palmandpine.example') {
    const login = await this.page.request.post(`${API}/auth/login`, { headers: { origin: WEB }, data: { email, password: PASSWORD } });
    expect(login.ok(), await login.text()).toBe(true);
    this.csrf = ((await (await this.page.request.get(`${API}/auth/me`)).json()) as { csrfToken: string }).csrfToken;
  }
  async post<T = unknown>(path: string, data: object = {}): Promise<T> {
    const response = await this.page.request.post(`${API}${path}`, { headers: this.headers(), data });
    expect(response.ok(), `${path}: ${await response.text()}`).toBe(true);
    return (await response.text().then((t) => (t ? JSON.parse(t) : null))) as T;
  }
  async get<T>(path: string): Promise<T> {
    const response = await this.page.request.get(`${API}${path}`);
    expect(response.ok(), `${path}: ${await response.text()}`).toBe(true);
    return (await response.json()) as T;
  }
  reset = () => this.post('/demo/reset', { confirm: 'RESET' });
  skip = (minutes: number) => this.post('/demo/clock', { action: 'ADVANCE', minutes });
  /** Cancels the 4:00 pm haircut with Anu through the interface. */
  async cancelHaircut() {
    await this.page.goto('/overview');
    await this.page.getByRole('button', { name: /4:00 – 4:45 pm with Anu/ }).first().click();
    await this.page.getByRole('button', { name: 'Cancel & find a replacement' }).click();
    await this.page.getByRole('alertdialog').getByRole('button', { name: 'Cancel & find a replacement' }).click();
    await expect(this.page.getByText('SlotBack is asking the waitlist now.')).toBeVisible();
  }
  /** The link in the newest message for this person, as the simulated inbox gives it. */
  async linkFor(name: string) {
    const { messages } = await this.get<{ messages: { id: string; customerName: string }[] }>('/demo/inbox');
    const message = messages.find((m) => m.customerName.startsWith(name));
    expect(message, `a message for ${name}`).toBeTruthy();
    return (await this.post<{ url: string }>(`/demo/inbox/${message!.id}/link`)).url;
  }
}

/** A customer has a separate browser context: no staff cookie and no shared storage. */
export async function customer(browser: Browser, url: string, colorScheme: 'light' | 'dark' = 'light') {
  const context: BrowserContext = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, colorScheme, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(url);
  return page;
}
export const test = base.extend<{ staff: Staff }>({
  staff: async ({ page }, use) => { const staff = new Staff(page); await staff.signIn(); await staff.reset(); await use(staff); },
});
export { expect };
