/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

// e2e-lane: viewer-e2e

/**
 * A measure, not a test: what issuing a model's whole default set as PDF costs in the real app. It loads a model,
 * presses "Issue as PDF" where the set arrives, and prints how long the PDF step took (the marks `pdf-build.ts` leaves
 * on the performance timeline), the JS heap while it ran, and where it saved the PDF, so a change to the PDF writer is
 * compared before and after on the same model and the two files are compared page by page.
 *
 * It runs only when asked, so CI skips it:
 *
 *   IFCSHEET_PDF_MEASURE=1 npx playwright test tests/e2e/issue-pdf-measure.e2e.spec.ts --project=viewer-e2e-ci
 *
 *   IFCSHEET_PDF_MODEL    the IFC to load (default: the committed FZK house)
 *   IFCSHEET_PDF_OUT      where the PDF is saved (default: test-results/issue-pdf-measure.pdf)
 *   IFCSHEET_PDF_MINUTES  how long the whole run may take (default: 30)
 *   IFCSHEET_PDF_ANNOTATE=1  annotate the whole set (tags, dimensions, levels) before issuing it
 *   IFCSHEET_PDF_GC=1     also record the browser's garbage collections and print the largest heap one found and one
 *                         left during the PDF step (the live heap's peak); the trace of a long run is large
 *
 * The heap is read from outside every 50 ms, but the page answers only between two sheets, so the samples are the heap
 * as each sheet starts: what the PDF holds so far, not the top of a sheet's own work. The garbage-collection figures
 * do not have that gap.
 */

import { mkdirSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { test, expect } from '@playwright/test';

const MODEL = resolve(process.env.IFCSHEET_PDF_MODEL ?? join(process.cwd(), 'apps/viewer/src/test/__fixtures__/AC20-FZK-Haus.ifc'));
const OUT = resolve(process.env.IFCSHEET_PDF_OUT ?? join(process.cwd(), 'test-results/issue-pdf-measure.pdf'));
const MINUTES = Number(process.env.IFCSHEET_PDF_MINUTES ?? 30);
const START = 'ifcsheet:issue-pdf:start';
const END = 'ifcsheet:issue-pdf:end';
const MB = (bytes: number) => `${(bytes / 1048576).toFixed(1)} MB`;

interface TraceEvent { name?: string; ts?: number; pid?: number; tid?: number; args?: { usedHeapSizeBefore?: number; usedHeapSizeAfter?: number } }

test.use({ viewport: { width: 1400, height: 900 } });

test('measure: the whole default set issued as PDF', async ({ page, browser }) => {
  test.skip(!process.env.IFCSHEET_PDF_MEASURE, 'a measure, run on request: IFCSHEET_PDF_MEASURE=1');
  test.setTimeout(MINUTES * 60_000);
  // The first-run tour would sit over the wall.
  await page.addInitScript(() => localStorage.setItem('ifc-lite:tours:v1', JSON.stringify({ notices: { 'ifcsheet-tour': '2026-01-01' }, tours: {} })));
  await page.goto('/');
  await page.locator('input[type="file"]').first().setInputFiles(MODEL);
  // The set arrives with its two one-click actions: annotate it, issue it.
  const actions = page.getByTestId('intro-actions');
  await actions.waitFor({ timeout: MINUTES * 60_000 });
  const issue = actions.getByRole('button', { name: 'Issue as PDF' });
  await expect(issue).toBeEnabled();
  if (process.env.IFCSHEET_PDF_ANNOTATE) {
    // Annotate the whole set first (tags, dimensions, levels), so the sheets carry what an issued set carries.
    const annotate = actions.getByRole('button').first();
    await annotate.click();
    await expect(annotate).toBeDisabled({ timeout: 10_000 }).catch(() => undefined);
    await expect(annotate).toBeEnabled({ timeout: MINUTES * 60_000 });
    await expect(issue).toBeEnabled();
  }

  const cdp = await page.context().newCDPSession(page);
  if (process.env.IFCSHEET_PDF_GC) await browser.startTracing(page, { categories: ['-*', 'devtools.timeline', 'v8', 'blink.user_timing'] });
  const samples: { used: number; inPdf: boolean }[] = [];
  let polling = true;
  const poll = (async () => {
    while (polling) {
      try {
        const { usedSize } = await cdp.send('Runtime.getHeapUsage');
        const [started, ended] = await page.evaluate(([s, e]) => [performance.getEntriesByName(s).length, performance.getEntriesByName(e).length], [START, END]);
        samples.push({ used: usedSize, inPdf: started > ended });
      } catch (err) {
        console.log(`heap sampling stopped: ${err instanceof Error ? err.message : String(err)}`);
        return;
      }
      await new Promise((r) => setTimeout(r, 50));
    }
  })();

  const clicked = Date.now();
  const saved = page.waitForEvent('download', { predicate: (d) => d.suggestedFilename().toLowerCase().endsWith('.pdf'), timeout: MINUTES * 60_000 });
  await issue.click();
  const download = await saved.catch(async (err: unknown) => {
    // What the app said instead of a PDF: a sheet that failed, a view that timed out.
    console.log(`no PDF was saved; the app said: ${await actions.innerText().catch(() => '(nothing readable)')}`);
    throw err;
  });
  const wallMs = Date.now() - clicked;
  mkdirSync(dirname(OUT), { recursive: true });
  await download.saveAs(OUT);
  polling = false;
  await poll;

  const marks = await page.evaluate(([s, e]) => [performance.getEntriesByName(s).at(-1)?.startTime ?? null, performance.getEntriesByName(e).at(-1)?.startTime ?? null], [START, END]);
  expect(marks[0], 'the PDF step left its start mark').not.toBeNull();
  expect(marks[1], 'the PDF step left its end mark').not.toBeNull();
  const pdfMs = (marks[1] ?? 0) - (marks[0] ?? 0);
  const inPdf = samples.filter((s) => s.inPdf).map((s) => s.used);
  const all = samples.map((s) => s.used);
  await cdp.send('HeapProfiler.collectGarbage');
  const after = (await cdp.send('Runtime.getHeapUsage')).usedSize;

  let gc: { before: number; after: number; count: number } | null = null;
  if (process.env.IFCSHEET_PDF_GC) {
    const parsed = JSON.parse((await browser.stopTracing()).toString('utf8')) as { traceEvents?: TraceEvent[] } | TraceEvent[];
    const events = Array.isArray(parsed) ? parsed : (parsed.traceEvents ?? []);
    const start = events.filter((e) => e.name === START).at(-1);
    const end = events.filter((e) => e.name === END).at(-1);
    if (start?.ts !== undefined && end?.ts !== undefined) {
      // The page's own thread, between the two marks: workers collect their own heaps.
      const during = events.filter((e) => (e.name === 'MajorGC' || e.name === 'MinorGC') && e.pid === start.pid && e.tid === start.tid && e.ts !== undefined && e.ts >= start.ts! && e.ts <= end.ts!);
      gc = { count: during.length, before: Math.max(0, ...during.map((e) => e.args?.usedHeapSizeBefore ?? 0)), after: Math.max(0, ...during.map((e) => e.args?.usedHeapSizeAfter ?? 0)) };
    }
  }

  const result = {
    model: MODEL, pdf: OUT, pdfBytes: statSync(OUT).size,
    issueWallMs: wallMs, pdfStepMs: Math.round(pdfMs),
    heapSamples: samples.length, heapSamplesInPdfStep: inPdf.length,
    peakHeapBytes: all.length ? Math.max(...all) : null, peakHeapInPdfStepBytes: inPdf.length ? Math.max(...inPdf) : null,
    heapAfterGcBytes: after, gcInPdfStep: gc,
  };
  console.log('--- issue PDF measure ---');
  console.log(`model            ${MODEL}`);
  console.log(`PDF saved        ${OUT} (${MB(result.pdfBytes)})`);
  console.log(`issue, in all    ${(wallMs / 1000).toFixed(1)} s (drawing the sheets, then the PDF)`);
  console.log(`PDF step         ${(pdfMs / 1000).toFixed(2)} s`);
  console.log(`peak JS heap     ${all.length ? MB(Math.max(...all)) : 'no sample'} over ${samples.length} samples`);
  console.log(`  in the PDF step ${inPdf.length ? MB(Math.max(...inPdf)) : 'no sample'} over ${inPdf.length} samples`);
  console.log(`heap after a GC  ${MB(after)}`);
  if (gc) console.log(`GCs in PDF step  ${gc.count}: largest heap found ${MB(gc.before)}, largest left live ${MB(gc.after)}`);
  else if (process.env.IFCSHEET_PDF_GC) console.log('GCs in PDF step  the trace did not hold the PDF marks');
  console.log(`JSON ${JSON.stringify(result)}`);
});
