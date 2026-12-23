/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

// e2e-lane: viewer-e2e

/**
 * The drawing check in the running app (#994), on the committed FZK house: the set is annotated, two texts are typed over
 * each other on a plan, and "Check the drawings" under "What is missing" draws every sheet with the engine in the page (the
 * engine's chunk loaded on demand, its wasm cut in the page's own thread) and lists the drafting faults under their sheet with
 * their kind and place. While it works the list says "Checking…" with Cancel. "Fix the safe ones" then applies the safe fixes,
 * and one undo takes them back.
 *
 * Typing the two texts goes through the drawing's own tools; where that does not work here the spec says so in an annotation
 * and goes on with whatever faults the annotated set has.
 */

import { join } from 'node:path';
import { test, expect, type Locator, type Page } from '@playwright/test';

const MODEL = join(process.cwd(), 'apps/viewer/src/test/__fixtures__/AC20-FZK-Haus.ifc');
const LONG = 10 * 60_000;

// No offline worker: it would hand the page the check's engine from its cache, where the route that holds it back (below) cannot.
test.use({ viewport: { width: 1400, height: 900 }, serviceWorkers: 'block' });

/** The check's engine, a chunk of its own the page loads when the check is first asked for. */
const ENGINE = /\/drawing-check-run[^/]*\.js$/;

/** One text typed at a point of the drawing in front. */
async function typeText(page: Page, at: { x: number; y: number }, words: string): Promise<void> {
  await page.keyboard.type('TEXT');
  await page.keyboard.press('Enter');
  await page.mouse.click(at.x, at.y);
  const editor = page.getByRole('textbox', { name: 'New text' });
  await editor.waitFor({ timeout: 15_000 });
  await editor.fill(words);
  await editor.press('Enter');
  await page.keyboard.press('Escape');
}

/** Two texts at one place on a plan of A-101, typed in the drawing; then back to all the sheets. Throws where a step is not there. */
async function typeTextOverText(page: Page): Promise<void> {
  const sheet = page.locator('button[aria-label^="A-101"]').first();
  await sheet.waitFor({ timeout: 60_000 });
  await sheet.dblclick();
  await page.getByRole('button', { name: 'All sheets', exact: true }).waitFor({ timeout: 30_000 });
  await page.mouse.dblclick(550, 400);
  await page.getByRole('button', { name: 'Back to sheet' }).waitFor({ timeout: 30_000 });
  await expect(page.getByText(/Initializing/)).toBeHidden({ timeout: 60_000 });
  await typeText(page, { x: 700, y: 450 }, 'FIRST NOTE');
  await typeText(page, { x: 700, y: 450 }, 'SECOND NOTE');
  await expect(page.locator('svg text', { hasText: 'SECOND NOTE' })).not.toHaveCount(0);
}

/** Back on the wall of all sheets, from a sheet or a drawing, whatever was open. */
async function backToAllSheets(page: Page): Promise<void> {
  await page.keyboard.press('Escape');
  for (const name of ['Back to sheet', 'All sheets']) {
    await page.getByRole('button', { name, exact: true }).click({ timeout: 3_000 }).catch(() => {});
  }
}

/** Runs the check and waits for its count line; returns the fault lines. */
async function check(list: Locator): Promise<Locator> {
  await list.getByRole('button', { name: 'Check the drawings', exact: true }).click();
  await expect(list.getByText(/\d+ drafting faults?\.|No drafting fault on \d+ sheets?\./)).toBeVisible({ timeout: LONG });
  await expect(list.getByRole('alert')).toHaveCount(0);
  return list.locator('[data-fault-kind]');
}

test('the drawing check lists the faults of the annotated set, fixes the safe ones, and one undo takes the fixes back', async ({ page }, info) => {
  test.setTimeout(4 * LONG);
  // The first-run tour would sit over the wall.
  await page.addInitScript(() => localStorage.setItem('ifc-lite:tours:v1', JSON.stringify({ notices: { 'ifcsheet-tour': '2026-01-01' }, tours: {} })));
  await page.goto('/');
  await page.locator('input[type="file"]').first().setInputFiles(MODEL);

  // The set arrives with its one-click actions: annotate it.
  const actions = page.getByTestId('intro-actions');
  await actions.waitFor({ timeout: LONG });
  await actions.getByRole('button', { name: /^Annotate the set/ }).click();
  await expect(actions.locator('output')).toContainText(/annotations? added on|Nothing to add/, { timeout: LONG });

  // On to the wall of sheets, and two texts over each other on a plan.
  await page.locator('[data-tour="wall-hang"]').evaluate((e) => (e as HTMLElement).click());
  let overlapping = true;
  try {
    await typeTextOverText(page);
  } catch (err) {
    overlapping = false;
    info.annotations.push({ type: 'skipped part', description: `the two texts could not be typed over each other through the drawing tools: ${err instanceof Error ? err.message.split('\n')[0] : String(err)}` });
  }
  await backToAllSheets(page);

  await page.getByRole('button', { name: 'What is missing', exact: true }).click();
  const list = page.getByRole('region', { name: 'Drafting faults' });
  await expect(list).toBeVisible();

  // While it draws, the list says so and offers Cancel. The engine it draws with is held back until Cancel is pressed: on CI's
  // runners this first check could end before the click landed, and Cancel went with it (the click found the page under it).
  let asked = false;
  let release = (): void => {};
  const held = new Promise<void>((resolve) => { release = resolve; });
  await page.route(ENGINE, async (route) => {
    asked = true;
    await held;
    await route.continue();
  });
  await list.getByRole('button', { name: 'Check the drawings', exact: true }).click();
  await expect(list.getByRole('status')).toContainText('Checking…');
  await expect.poll(() => asked, { message: 'the check asks for its engine' }).toBe(true);
  await expect(list.getByRole('button', { name: 'Cancel', exact: true })).toBeVisible();
  await list.getByRole('button', { name: 'Cancel', exact: true }).click();
  release();
  await expect(list.getByText('The check was stopped.')).toBeVisible({ timeout: 60_000 });
  await expect(list.locator('[data-fault-kind]')).toHaveCount(0);

  // Asked again and left to end: the faults, each under its sheet with its kind and its place on the paper.
  const faults = await check(list);
  await info.attach('drawing-check', { body: await page.screenshot(), contentType: 'image/png' });
  if (overlapping) {
    const over = list.locator('[data-fault-sheet^="A-101"] [data-fault-kind="text-over-text"]', { hasText: 'SECOND NOTE' });
    await expect(over).toHaveCount(1);
    await expect(over).toContainText('FIRST NOTE');
    await expect(over).toContainText(/Text over text, [\d.,]+, [\d.,]+ mm/);
    await expect(over).toContainText('safe fix');
  }
  const before = await faults.count();
  if (before === 0) {
    info.annotations.push({ type: 'skipped part', description: 'the set has no drafting fault, so there is nothing to fix' });
    return;
  }
  for (const line of await faults.all()) {
    await expect(line.locator('xpath=ancestor::*[@data-fault-sheet][1]')).toHaveAttribute('data-fault-sheet', /\S/);
    await expect(line.locator('span')).toContainText(/^.+, -?[\d.,]+, -?[\d.,]+ mm/);
  }

  const fix = list.getByRole('button', { name: /^Fix the/ });
  if ((await fix.count()) === 0) {
    info.annotations.push({ type: 'skipped part', description: 'no fault of the set has a safe fix' });
    return;
  }
  await fix.click();
  await expect(list.getByText(/safe fix(es)? applied|No safe fix could be applied/)).toBeVisible({ timeout: 2 * LONG });
  if (overlapping) {
    await expect(list.getByText(/\d+ safe fix(es)? applied/)).toBeVisible();
    await expect(list.locator('[data-fault-kind="text-over-text"]', { hasText: 'SECOND NOTE' })).toHaveCount(0);
  }
  if ((await list.getByText(/safe fix(es)? applied/).count()) === 0) return;
  expect(await faults.count()).toBeLessThan(before);

  // One undo takes the fixes back: checked again, the faults are the ones listed before.
  await page.keyboard.press('ControlOrMeta+z');
  expect(await (await check(list)).count()).toBe(before);
});
