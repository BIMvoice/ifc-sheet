/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

// e2e-lane: viewer-e2e

/**
 * The privacy notice, the first notification a new user sees under IfcSheet's face, covers nothing of what it is shown
 * over. It came at the top centre and lay on the Wall's heading ("Your drawing set is already drawn.") at 1024x768, where
 * the header wraps to two rows, and at 1366x620, where the page is short. The notice, the heading, the header and the
 * footer are measured on the Wall's intro at both sizes; no two of them may overlap.
 */

import { test, expect, type Locator } from '@playwright/test';
import { join } from 'node:path';

const FIXTURE = join(process.cwd(), 'apps/viewer/public/samples/bloc-p4.ifc');

type Box = { x: number; y: number; width: number; height: number };

async function boxOf(target: Locator): Promise<Box> {
  const box = await target.boundingBox();
  if (!box) throw new Error('the element is not laid out');
  return box;
}

const overlap = (a: Box, b: Box): boolean => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

for (const [width, height] of [[1024, 768], [1366, 620]] as const) {
  test(`the privacy notice lies on nothing of the Wall's intro at ${width}x${height}`, async ({ page }) => {
    test.setTimeout(240000);
    await page.setViewportSize({ width, height });
    // The first-run tour would sit over the intro; the privacy notice is left to come, as it does on a first visit.
    await page.addInitScript(() => localStorage.setItem('ifc-lite:tours:v1', JSON.stringify({ notices: { 'ifcsheet-tour': '2026-01-01' }, tours: {} })));
    await page.goto('/');
    await page.locator('input[type="file"]').first().setInputFiles(FIXTURE);
    await page.locator('[data-tour="wall-hang"]').waitFor({ timeout: 180000 });
    const notice = page.locator('[data-toast-stack="face"] [data-toast-seq]').filter({ hasText: 'action log' }).first();
    await notice.waitFor({ timeout: 30000 });

    const shown = await boxOf(notice);
    const heading = await boxOf(page.locator('[data-ifcsheet-shell] h1').first());
    const header = await boxOf(page.locator('[data-ifcsheet-shell] header').first());
    const footer = await boxOf(page.locator('[data-ifcsheet-credit]').first());
    expect(overlap(shown, heading), `the notice ${JSON.stringify(shown)} lies on the heading ${JSON.stringify(heading)}`).toBe(false);
    expect(overlap(shown, header), 'the notice lies on the header').toBe(false);
    expect(overlap(shown, footer), 'the notice lies on the footer and its links').toBe(false);
    expect(shown.y + shown.height <= height && shown.x + shown.width <= width, 'the notice is inside the window').toBe(true);
  });
}
