/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

// e2e-lane: viewer-e2e

/**
 * Nothing sits on the card at the side of a drawing, nor on the pill that brings a hidden card back. The drawing's
 * underlay button stood in the drawing's top right corner, which is the card's corner: it showed through the card,
 * and with the card put away it cut the end off "Show the card". The underlay button, the button that hides the
 * card and the card are measured here at 1024x768 and 1280x800, shown and hidden; no two of them may overlap.
 */

import { test, expect, type Locator, type Page } from '@playwright/test';
import { join } from 'node:path';

const FIXTURE = join(process.cwd(), 'apps/viewer/public/samples/bloc-p4.ifc');
test.use({ viewport: { width: 1400, height: 900 } });

type Box = { x: number; y: number; width: number; height: number };

async function boxOf(target: Locator): Promise<Box> {
  const box = await target.boundingBox();
  if (!box) throw new Error('the element is not laid out');
  return box;
}

const overlap = (a: Box, b: Box): boolean => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

async function openPlan(page: Page): Promise<void> {
  // The first-run tour would sit over the wall.
  await page.addInitScript(() => localStorage.setItem('ifc-lite:tours:v1', JSON.stringify({ notices: { 'ifcsheet-tour': '2026-01-01' }, tours: {} })));
  await page.goto('/');
  await page.locator('input[type="file"]').first().setInputFiles(FIXTURE);
  const hang = page.locator('[data-tour="wall-hang"]');
  await hang.waitFor({ timeout: 180000 });
  await hang.evaluate((e) => (e as HTMLElement).click());
  const sheet = page.locator('button[aria-label^="A-101"]').first();
  await sheet.waitFor();
  await sheet.dblclick();
  await page.getByRole('button', { name: 'All sheets', exact: true }).waitFor();
  // The plan on the sheet, where it is drawn: a fixed point missed it while the paper still settled.
  const plan = page.locator('[data-viewport-id]').first();
  await plan.waitFor();
  const at = await boxOf(plan);
  await page.mouse.dblclick(at.x + at.width / 2, at.y + at.height / 2);
  await expect(page.getByRole('button', { name: 'Back to sheet' })).toBeVisible();
  await expect(page.getByText(/Initializing/)).toBeHidden({ timeout: 60000 });
}

test('the underlay button, the card and its hide button never overlap, card shown or hidden', async ({ page }) => {
  test.setTimeout(240000);
  await openPlan(page);
  // A tool's card: the Dimension tool, running.
  await page.getByRole('button', { name: 'Dimension', exact: true }).click();
  const card = page.locator('[data-wall-card-host] aside').first();
  const fold = page.locator('button[data-card-fold]');
  const underlay = page.getByRole('button', { name: 'Underlay', exact: true });
  await expect(card).toBeVisible();

  for (const window of [{ width: 1024, height: 768 }, { width: 1280, height: 800 }]) {
    const at = `${window.width}x${window.height}`;
    await page.setViewportSize(window);
    await expect(fold).toHaveAttribute('aria-expanded', 'true');
    await page.waitForTimeout(300);

    const shown = { card: await boxOf(card), fold: await boxOf(fold), underlay: await boxOf(underlay) };
    expect(overlap(shown.underlay, shown.card), `the underlay button is on the card at ${at}`).toBe(false);
    expect(overlap(shown.fold, shown.card), `the hide button is on the card at ${at}`).toBe(false);
    expect(overlap(shown.underlay, shown.fold), `the underlay button is on the hide button at ${at}`).toBe(false);

    // Put the card away, by a click where the button is.
    await page.mouse.click(shown.fold.x + shown.fold.width / 2, shown.fold.y + shown.fold.height / 2);
    await expect(fold).toHaveAttribute('aria-expanded', 'false');
    await expect(card).toBeHidden();
    const pill = await boxOf(fold);
    expect(overlap(await boxOf(underlay), pill), `the underlay button is on "Show the card" at ${at}`).toBe(false);
    expect(pill.x + pill.width, `"Show the card" ends inside the window at ${at}`).toBeLessThanOrEqual(window.width);

    // And back, for the next window.
    await page.mouse.click(pill.x + pill.width / 2, pill.y + pill.height / 2);
    await expect(card).toBeVisible();
  }
});
