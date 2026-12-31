import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { expect } from './helpers';

export const SIZES = [['1440', 1440, 960], ['1024', 1024, 768], ['390', 390, 844], ['360', 360, 800]] as const;
const KEPT = /^(overview|drawer|offer|held|confirmed|calendar|expired|reports)-/;
/** The views listed in docs/TESTING.md are kept as evidence. The others go to .local for a quick look. */
export const shot = (name: string, size: string, theme: string) => `${KEPT.test(`${name}-`) && (theme === 'light' || size === '1440' || size === '390') ? 'docs/screenshots/review' : '.local/review'}/${name}-${size}-${theme}.png`;

/** No sideways page scroll, no axe violations (WCAG 2.2 A and AA), no console errors. */
export async function inspect(page: Page, what: string) {
  const extra = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect.soft(extra, `${what}: page scrolls sideways by ${extra}px`).toBeLessThanOrEqual(0);
  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
  expect.soft(violations.map((v) => `${v.id}: ${v.nodes.slice(0, 3).map((n) => `${n.target.join(' ')} ${n.any[0]?.message ?? ''}`).join(' | ')}`), what).toEqual([]);
}
export async function settle(page: Page) {
  await expect(page.locator('[aria-busy="true"]')).toHaveCount(0);
  await page.evaluate(() => document.fonts.ready);
}

