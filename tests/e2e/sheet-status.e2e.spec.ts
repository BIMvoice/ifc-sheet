/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

// e2e-lane: viewer-e2e

/** The status chosen in the issue panel is on the open sheet at once: in a box beside the title block, its words inside the box in the browser's own font. */

import { test, expect } from '@playwright/test';
import { openDemoSheet } from './wall-demo.helpers';

test('a status chosen in the issue panel is drawn beside the title block, and None takes it away', async ({ page }) => {
  test.setTimeout(240000);
  await openDemoSheet(page);
  const sheet = page.locator('svg[data-sheet-id]').filter({ has: page.locator('[data-title-block]') }).first();
  const mark = sheet.locator('[data-sheet-status]');
  await expect(mark).toHaveCount(0);

  await page.getByRole('button', { name: 'Issue the set' }).click();
  const status = page.getByLabel('Status on every sheet');
  for (const [value, text] of [['tender', 'For tender'], ['notForConstruction', 'Not for construction']]) {
    await status.selectOption(value);
    await expect(mark).toHaveText(text);
    const box = (await mark.locator('rect').boundingBox())!, words = (await mark.locator('text').boundingBox())!, block = (await sheet.locator('[data-title-block]').boundingBox())!;
    expect(words.x).toBeGreaterThanOrEqual(box.x);
    expect(words.x + words.width).toBeLessThanOrEqual(box.x + box.width);
    expect(words.y).toBeGreaterThanOrEqual(box.y);
    expect(words.y + words.height).toBeLessThanOrEqual(box.y + box.height);
    expect(box.x + box.width).toBeLessThan(block.x);
  }

  await status.selectOption('');
  await expect(mark).toHaveCount(0);
});
