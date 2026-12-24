/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
// e2e-lane: viewer-e2e

/**
 * A door type used on every floor is drawn on every floor. The loader used to hand a shape repeated eight times or more to the graphics
 * card as copies, outside the meshes the drawings are cut from: on the demo building the top floor's plan showed the lift door alone, and
 * the annotation tagged no other. It needs the real engine and its workers, so no unit test sees it.
 */

import { expect, test } from '@playwright/test';

test('the top floor of the demo building shows all its doors, each with its tag', async ({ page }) => {
  test.setTimeout(240_000);
  await page.addInitScript(() => localStorage.setItem('ifc-lite:tours:v1', JSON.stringify({ notices: { 'ifcsheet-tour': '2026-01-01' }, tours: {} })));
  await page.goto('/');
  await page.getByRole('button', { name: /^No model at hand\? Open the demo project/ }).click({ timeout: 60_000 });
  const actions = page.getByTestId('intro-actions');
  await actions.waitFor({ timeout: 120_000 });
  await actions.getByRole('button', { name: /^Annotate the set/ }).click();
  await expect(actions.locator('output')).toContainText(/annotations? added on/, { timeout: 120_000 });
  await page.locator('[data-tour="wall-hang"]').evaluate((e) => (e as HTMLElement).click());
  const sheet = page.locator('button[aria-label^="A-103"]').first();
  await sheet.waitFor({ timeout: 60_000 });
  await sheet.dblclick();
  await page.getByRole('button', { name: 'All sheets', exact: true }).waitFor({ timeout: 60_000 });
  // The floor's 17 doors: 4 flats with an entrance (D2) and 3 rooms' doors (D1) each, and the lift's (D1).
  const tags = async () => (await page.locator('svg text').allTextContents()).map((t) => t.trim()).filter((t) => /^D\d$/.test(t)).sort();
  await expect.poll(tags, { timeout: 60_000 }).toEqual([...Array<string>(13).fill('D1'), ...Array<string>(4).fill('D2')]);
});
