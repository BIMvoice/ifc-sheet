/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
// e2e-lane: viewer-e2e

/**
 * "Annotate the set" gives the drawings of a sheet room for their annotation, as `ifcsheet build --annotate` does: on the demo building
 * the level names of Section A-A ran into Section B-B, and the dimensions of the two plans of a sheet over each other.
 */

import { expect, test, type Page } from '@playwright/test';

/** The left and right edge of everything each drawing of the open sheet prints, in screen pixels, from left to right. */
const extents = (page: Page) => page.locator('g[data-viewport-id]').evaluateAll((gs) => gs.map((g) => {
  const boxes = [...g.querySelectorAll('text, line')].map((e) => e.getBoundingClientRect()).filter((b) => b.width + b.height > 0);
  return { left: Math.min(...boxes.map((b) => b.left)), right: Math.max(...boxes.map((b) => b.right)) };
}).sort((a, b) => a.left - b.left));

test('no drawing of an annotated sheet runs into the one beside it, and the plans are on the paper that holds them', async ({ page }) => {
  test.setTimeout(240_000);
  await page.addInitScript(() => localStorage.setItem('ifc-lite:tours:v1', JSON.stringify({ notices: { 'ifcsheet-tour': '2026-01-01' }, tours: {} })));
  await page.goto('/');
  await page.getByRole('button', { name: /^No model at hand\? Open the demo project/ }).click({ timeout: 60_000 });
  const actions = page.getByTestId('intro-actions');
  await actions.waitFor({ timeout: 120_000 });
  await actions.getByRole('button', { name: /^Annotate the set/ }).click();
  await expect(actions.locator('output')).toContainText(/annotations? added on/, { timeout: 120_000 });
  await expect(actions.getByTestId('annotate-paper')).toHaveText('A-101, A-102, A-103: now on A1 instead of A2, so the annotation fits. The scale stays the same.');
  await page.locator('[data-tour="wall-hang"]').evaluate((e) => (e as HTMLElement).click());
  for (const number of ['A-101', 'A-102', 'A-201', 'A-202', 'A-301']) {
    const sheet = page.locator(`button[aria-label^="${number}"]`).first();
    await sheet.scrollIntoViewIfNeeded();
    await sheet.dblclick();
    const back = page.getByRole('button', { name: 'All sheets', exact: true });
    await back.waitFor({ timeout: 60_000 });
    await expect(page.locator('g[data-viewport-id]').first()).toBeVisible();
    await expect.poll(async () => { const [a, b] = await extents(page); return b.left - a.right; }, { message: `${number}: clear paper between its two drawings`, timeout: 30_000 }).toBeGreaterThan(0);
    await back.click();
    await sheet.waitFor({ timeout: 60_000 });
  }
});
