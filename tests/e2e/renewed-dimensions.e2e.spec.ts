/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
// e2e-lane: viewer-e2e

/**
 * A set dimensioned on one version of the house and continued on the next prints the lengths of the new one: the FZK-Haus is annotated,
 * then the same link serves it with an inner wall 30 cm further along, and the earlier project is continued on it.
 */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test, expect, type Page } from '@playwright/test';

const MODEL = join(process.cwd(), 'apps/viewer/src/test/__fixtures__/AC20-FZK-Haus.ifc');
const POINT = /^#18415= IFCCARTESIANPOINT\(\(3\.8,/m;

const figures = async (page: Page): Promise<string[]> =>
  (await page.locator('svg text').allTextContents()).map((t) => t.trim()).filter((t) => /^\d+\.\d\d$/.test(t));

// A project saved before the model its dimensions were measured on was kept with it has nothing to compare by, and is measured whole.
for (const kept of [true, false]) test(`the automatic dimensions of a project continued ${kept ? 'with' : 'without'} its model state are those of the new version`, async ({ page }) => {
  test.setTimeout(300000);
  const v1 = readFileSync(MODEL, 'latin1');
  expect(POINT.test(v1)).toBe(true);
  let served = v1;
  await page.route((url) => url.pathname === '/samples/house.ifc', (route) => route.fulfill({ body: Buffer.from(served, 'latin1'), contentType: 'application/x-step' }));

  await page.goto('/?model=/samples/house.ifc');
  const actions = page.getByTestId('intro-actions');
  await actions.getByRole('button', { name: /^Annotate the set/ }).click({ timeout: 120000 });
  await expect(actions.locator('output')).toContainText(/annotations? added on/, { timeout: 120000 });
  await page.locator('[data-tour="wall-hang"]').evaluate((e: HTMLElement) => e.click());
  await expect.poll(() => figures(page), { timeout: 60000 }).toContain('3.61');
  // The project is saved on its own a moment after a change.
  await page.waitForTimeout(8000);

  if (!kept) await page.evaluate(() => new Promise<void>((resolve, reject) => {
    const open = indexedDB.open('ifcsheet-autosave-snapshots');
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const clear = open.result.transaction('snapshots', 'readwrite').objectStore('snapshots').clear();
      clear.onsuccess = () => { open.result.close(); resolve(); };
      clear.onerror = () => reject(clear.error);
    };
  }));
  served = v1.replace(POINT, '#18415= IFCCARTESIANPOINT((4.1,');
  await page.goto('/?model=/samples/house.ifc');
  await page.getByText('An earlier project of this model').waitFor({ timeout: 120000 });
  await page.getByRole('button', { name: 'Continue', exact: true }).first().click();
  await expect.poll(() => figures(page), { timeout: 60000 }).toEqual(expect.arrayContaining(['4.22', '3.31', '1.05', '0.32']));
  const now = await figures(page);
  for (const old of ['3.92', '3.61', '3.50', '3.37']) expect(now).not.toContain(old);
});
