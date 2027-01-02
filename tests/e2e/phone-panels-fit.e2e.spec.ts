/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
// e2e-lane: viewer-e2e

/** The Presentation and Document panels fit a phone. Their buttons covered the counters, and both were cut off at the right. */
import { expect, test } from '@playwright/test';

test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    window.localStorage.setItem('ifclite.extensions.privacy-disclosure.v2', 'e2e acknowledged');
  });
  await page.goto('/?model=/samples/building-architecture.ifc');
  await page.getByRole('button', { name: 'Open the panel list' }).click({ timeout: 180_000 });
});

test('Presentation: the buttons are clear of the counters and the empty strip is readable', async ({ page }) => {
  await page.getByRole('button', { name: 'Presentation', exact: true }).click();
  const hint = page.getByText(/^Save collection views here/);
  await expect(hint).toBeVisible();
  const boxOf = async (name: RegExp) => (await page.getByText(name).first().boundingBox())!;
  const save = (await page.getByRole('button', { name: 'Save current collection as presentation view' }).boundingBox())!;
  const first = (await page.getByRole('button', { name: /^Set collection from/ }).boundingBox())!;
  for (const counter of [await boxOf(/^\d+ in collection$/), await boxOf(/^\d+ views?$/)]) {
    for (const button of [first, save]) {
      const apart = counter.x + counter.width <= button.x || button.x + button.width <= counter.x
        || counter.y + counter.height <= button.y || button.y + button.height <= counter.y;
      expect(apart, `${JSON.stringify(counter)} against ${JSON.stringify(button)}`).toBe(true);
    }
  }
  expect(save.x + save.width).toBeLessThanOrEqual(390);
  // The strip scrolls sideways for saved views; with none, its text needs no scrolling.
  expect(await hint.evaluate((el) => { const strip = el.parentElement!.parentElement!; return strip.scrollWidth - strip.clientWidth; })).toBeLessThanOrEqual(1);
});

test('Document: a block is edited within the screen, and its page is below it', async ({ page }) => {
  await page.getByRole('button', { name: 'Document', exact: true }).click();
  const blocks = page.locator('[data-document-blocks]');
  await expect(blocks).toBeVisible();
  const box = (await blocks.boundingBox())!;
  expect(box.x + box.width).toBeLessThanOrEqual(390);
  const preview = (await blocks.locator('xpath=following-sibling::div').boundingBox())!;
  expect(preview.width).toBeGreaterThan(300);
  expect(preview.y).toBeGreaterThanOrEqual(box.y + box.height - 1);
  // A page wider than the screen is scrolled to, from its left edge on.
  const paper = (await page.locator('[data-document-preview-paper]').first().boundingBox())!;
  expect(paper.x).toBeGreaterThanOrEqual(preview.x);

  await page.getByRole('button', { name: 'Add block' }).click();
  await page.getByRole('menuitem', { name: /^Table/ }).click();
  const table = page.locator('[data-table-block-editor]');
  const title = (await table.locator('[data-block-title-editor]').boundingBox())!;
  const caption = (await table.getByRole('textbox', { name: 'Table caption' }).boundingBox())!;
  expect(caption.y).toBeGreaterThanOrEqual(title.y + title.height - 1);
  expect((await table.locator('select').nth(1).boundingBox())!.width).toBeGreaterThan(80);
});
