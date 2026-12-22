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
 * It also prints the page's long tasks from the click to the saved file (the browser's own `longtask` entries, 50 ms
 * and over): how many, how many over 200 ms, the longest, and for each one over 200 ms the sheet and the pieces of the
 * issue it ran in (drawing the views, the sheet's paper, its SVG text, the PDF's parse, runs, svg2pdf, compression and
 * output), from the measures `issue/turns.ts` leaves when this spec asks for them.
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
 *   IFCSHEET_PDF_HANDOVER=1  hand the set over instead: open "Issue the set", press "Hand over (ZIP)" and wait for the
 *                         package's .zip (saved where IFCSHEET_PDF_OUT says, default test-results/issue-pdf-measure.zip).
 *                         The PDF is written as before, inside the package; it also prints the long tasks of the ZIP
 *                         step (the `zip` measure of `issue/run.ts`) and of everything after the PDF step
 *
 * The heap is read from outside every 50 ms, but the page answers only between two sheets, so the samples are the heap
 * as each sheet starts: what the PDF holds so far, not the top of a sheet's own work. The garbage-collection figures
 * do not have that gap.
 */

import { mkdirSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { test, expect } from '@playwright/test';

const MODEL = resolve(process.env.IFCSHEET_PDF_MODEL ?? join(process.cwd(), 'apps/viewer/src/test/__fixtures__/AC20-FZK-Haus.ifc'));
/** Hand the set over (the package's ZIP, the PDF inside it) rather than issue the PDF alone. */
const HANDOVER = Boolean(process.env.IFCSHEET_PDF_HANDOVER);
const SAVED_AS = HANDOVER ? '.zip' : '.pdf';
const OUT = resolve(process.env.IFCSHEET_PDF_OUT ?? join(process.cwd(), `test-results/issue-pdf-measure${SAVED_AS}`));
const MINUTES = Number(process.env.IFCSHEET_PDF_MINUTES ?? 30);
const START = 'ifcsheet:issue-pdf:start';
const END = 'ifcsheet:issue-pdf:end';
const MB = (bytes: number) => `${(bytes / 1048576).toFixed(1)} MB`;
/** The prefix of the issue's measures (`PHASE_PREFIX` in `apps/viewer/src/issue/turns.ts`). */
const PHASE = 'ifcsheet:issue:';
/** The measures that span a whole sheet; the others are the pieces inside one. */
const WHOLE_SHEET = new Set(['draw-sheet', 'pdf-sheet']);
/** The measure of the issue's ZIP (`zipped` in `apps/viewer/src/issue/run.ts`). */
const ZIP_STEP = 'zip';
const STALL_MS = 200;

interface Span { name: string; start: number; duration: number; sheet: string }
interface Stall { start: number; duration: number; sheet: string; pieces: Record<string, number> }

const overlap = (a: { start: number; duration: number }, b: { start: number; duration: number }) =>
  Math.max(0, Math.min(a.start + a.duration, b.start + b.duration) - Math.max(a.start, b.start));

/** Each long task with the sheet it ran in and how many of its milliseconds fell in each piece of the issue. */
function attribute(tasks: { start: number; duration: number }[], spans: Span[]): Stall[] {
  const sheets = spans.filter((s) => WHOLE_SHEET.has(s.name));
  const pieces = spans.filter((s) => !WHOLE_SHEET.has(s.name));
  return tasks.map((task) => {
    const sheet = sheets.map((s) => ({ s, ms: overlap(task, s) })).filter((o) => o.ms > 0).sort((a, b) => b.ms - a.ms)[0]?.s;
    const by: Record<string, number> = {};
    let named = 0;
    for (const p of pieces) {
      const ms = overlap(task, p);
      if (ms <= 0) continue;
      by[p.name] = (by[p.name] ?? 0) + ms;
      named += ms;
    }
    // What no piece covers: between two pieces of a sheet, or outside the issue's own code (React, the tabs' drawings).
    if (task.duration - named > 1) by[sheet ? `${sheet.name}, between pieces` : 'outside the measures'] = task.duration - named;
    return { start: task.start, duration: task.duration, sheet: sheet?.sheet ?? '', pieces: by };
  });
}

interface TraceEvent { name?: string; ts?: number; pid?: number; tid?: number; args?: { usedHeapSizeBefore?: number; usedHeapSizeAfter?: number } }

test.use({ viewport: { width: 1400, height: 900 } });

test('measure: the whole default set issued as PDF', async ({ page, browser }) => {
  test.skip(!process.env.IFCSHEET_PDF_MEASURE, 'a measure, run on request: IFCSHEET_PDF_MEASURE=1');
  test.setTimeout(MINUTES * 60_000);
  // The first-run tour would sit over the wall.
  await page.addInitScript(() => localStorage.setItem('ifc-lite:tours:v1', JSON.stringify({ notices: { 'ifcsheet-tour': '2026-01-01' }, tours: {} })));
  // The issue leaves a measure per piece of its work, and every long task of the page is kept.
  await page.addInitScript(() => {
    const w = window as unknown as { __ifcsheetIssueTimeline?: boolean; __ifcsheetLongTasks?: { start: number; duration: number }[] };
    w.__ifcsheetIssueTimeline = true;
    const kept: { start: number; duration: number }[] = [];
    w.__ifcsheetLongTasks = kept;
    if (typeof PerformanceObserver !== 'undefined' && PerformanceObserver.supportedEntryTypes.includes('longtask')) {
      new PerformanceObserver((list) => {
        for (const e of list.getEntries()) kept.push({ start: e.startTime, duration: e.duration });
      }).observe({ type: 'longtask', buffered: true });
    }
  });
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

  // The handover is in the issue panel of the bar, not among the set's two one-click actions.
  const panel = page.getByRole('complementary', { name: 'Issue the set' });
  let press = issue;
  if (HANDOVER) {
    await page.getByRole('button', { name: 'Issue the set', exact: true }).click();
    press = panel.getByRole('button', { name: 'Hand over (ZIP)' });
    await expect(press).toBeEnabled();
  }
  const clickedAt = await page.evaluate(() => performance.now());
  const clicked = Date.now();
  const saved = page.waitForEvent('download', { predicate: (d) => d.suggestedFilename().toLowerCase().endsWith(SAVED_AS), timeout: MINUTES * 60_000 });
  await press.click();
  const download = await saved.catch(async (err: unknown) => {
    // What the app said instead of the file: a sheet that failed, a view that timed out.
    const said = HANDOVER ? panel.innerText() : actions.innerText();
    console.log(`no ${SAVED_AS} was saved; the app said: ${await said.catch(() => '(nothing readable)')}`);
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
  // A turn for the observer to hand over the last tasks, then the tasks since the click and the issue's measures.
  await page.waitForTimeout(500);
  const timeline = await page.evaluate((prefix) => ({
    tasks: (window as unknown as { __ifcsheetLongTasks?: { start: number; duration: number }[] }).__ifcsheetLongTasks ?? null,
    spans: performance.getEntriesByType('measure').filter((m) => m.name.startsWith(prefix))
      .map((m) => ({ name: m.name.slice(prefix.length), start: m.startTime, duration: m.duration, sheet: String((m as PerformanceMeasure).detail ?? '') })),
  }), PHASE);
  const tasks = (timeline.tasks ?? []).filter((t) => t.start + t.duration > clickedAt);
  const stalls = attribute(tasks, timeline.spans);
  const over = stalls.filter((s) => s.duration > STALL_MS).sort((a, b) => b.duration - a.duration);
  const [pdfStart, pdfEnd] = [marks[0] ?? 0, marks[1] ?? 0];
  const inPdfStep = (s: Stall) => s.start + s.duration > pdfStart && s.start < pdfEnd;
  const byPiece: Record<string, number> = {};
  for (const s of over) for (const [piece, ms] of Object.entries(s.pieces)) byPiece[piece] = (byPiece[piece] ?? 0) + ms;
  // The ZIP step and everything after the PDF step (the workbooks, the models' bytes, the ZIP, the download).
  const zipSpans = timeline.spans.filter((s) => s.name === ZIP_STEP);
  const zipStepMs = zipSpans.reduce((sum, s) => sum + s.duration, 0);
  const tally = (of: Stall[]) => ({
    count: of.length, over200: of.filter((s) => s.duration > STALL_MS).length,
    longestMs: Math.round(Math.max(0, ...of.map((s) => s.duration))), totalMs: Math.round(of.reduce((sum, s) => sum + s.duration, 0)),
  });
  const inZip = stalls.filter((s) => zipSpans.some((z) => overlap(s, z) > 0));
  const afterPdf = stalls.filter((s) => s.start + s.duration > pdfEnd);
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
    // In a handover, `pdf` is the package saved; the ZIP step is measured too.
    ...(HANDOVER ? { handover: true, zipStepMs: Math.round(zipStepMs) } : {}),
    issueWallMs: wallMs, pdfStepMs: Math.round(pdfMs),
    heapSamples: samples.length, heapSamplesInPdfStep: inPdf.length,
    peakHeapBytes: all.length ? Math.max(...all) : null, peakHeapInPdfStepBytes: inPdf.length ? Math.max(...inPdf) : null,
    heapAfterGcBytes: after, gcInPdfStep: gc,
    longTasks: timeline.tasks === null ? null : {
      count: tasks.length, over200: over.length, over200InPdfStep: over.filter(inPdfStep).length,
      longestMs: Math.round(Math.max(0, ...tasks.map((t) => t.duration))), totalMs: Math.round(tasks.reduce((sum, t) => sum + t.duration, 0)),
      over200ByPieceMs: Object.fromEntries(Object.entries(byPiece).map(([k, v]) => [k, Math.round(v)])),
      ...(HANDOVER ? { inZipStep: tally(inZip), afterPdfStep: tally(afterPdf) } : {}),
    },
  };
  console.log('--- issue PDF measure ---');
  console.log(`model            ${MODEL}`);
  console.log(`${HANDOVER ? 'package saved ' : 'PDF saved     '}   ${OUT} (${MB(result.pdfBytes)})`);
  console.log(`issue, in all    ${(wallMs / 1000).toFixed(1)} s (drawing the sheets, then the PDF)`);
  console.log(`PDF step         ${(pdfMs / 1000).toFixed(2)} s`);
  console.log(`peak JS heap     ${all.length ? MB(Math.max(...all)) : 'no sample'} over ${samples.length} samples`);
  console.log(`  in the PDF step ${inPdf.length ? MB(Math.max(...inPdf)) : 'no sample'} over ${inPdf.length} samples`);
  console.log(`heap after a GC  ${MB(after)}`);
  if (gc) console.log(`GCs in PDF step  ${gc.count}: largest heap found ${MB(gc.before)}, largest left live ${MB(gc.after)}`);
  else if (process.env.IFCSHEET_PDF_GC) console.log('GCs in PDF step  the trace did not hold the PDF marks');
  if (timeline.tasks === null) console.log('long tasks       the browser does not report them');
  else {
    console.log(`long tasks       ${tasks.length} of 50 ms and over, ${(tasks.reduce((sum, t) => sum + t.duration, 0) / 1000).toFixed(1)} s in all; longest ${Math.round(Math.max(0, ...tasks.map((t) => t.duration)))} ms`);
    console.log(`  over ${STALL_MS} ms     ${over.length} (${over.filter(inPdfStep).length} in the PDF step); ${timeline.spans.length} measures read`);
    for (const [piece, ms] of Object.entries(byPiece).sort((a, b) => b[1] - a[1])) console.log(`    ${piece.padEnd(28)} ${Math.round(ms)} ms`);
    console.log('  each, longest first (ms: at, long, sheet, pieces):');
    for (const s of over.slice(0, 40)) {
      const pieces = Object.entries(s.pieces).sort((a, b) => b[1] - a[1]).map(([piece, ms]) => `${piece} ${Math.round(ms)}`).join(', ');
      console.log(`    ${String(Math.round(s.start - clickedAt)).padStart(7)} ${String(Math.round(s.duration)).padStart(6)}  ${(s.sheet || '-').padEnd(10)} ${pieces}`);
    }
    if (over.length > 40) console.log(`    and ${over.length - 40} more`);
    if (HANDOVER) {
      if (!zipSpans.length) console.log(`ZIP step         no "${ZIP_STEP}" measure was read`);
      const [z, a] = [tally(inZip), tally(afterPdf)];
      console.log(`ZIP step         ${(zipStepMs / 1000).toFixed(2)} s; long tasks in it ${z.count}, over ${STALL_MS} ms ${z.over200}, longest ${z.longestMs} ms`);
      console.log(`after the PDF    long tasks ${a.count}, over ${STALL_MS} ms ${a.over200}, longest ${a.longestMs} ms, ${a.totalMs} ms in all (ms: at, long, pieces):`);
      for (const s of [...afterPdf].sort((x, y) => y.duration - x.duration).slice(0, 20)) {
        const pieces = Object.entries(s.pieces).sort((x, y) => y[1] - x[1]).map(([piece, ms]) => `${piece} ${Math.round(ms)}`).join(', ');
        console.log(`    ${String(Math.round(s.start - clickedAt)).padStart(7)} ${String(Math.round(s.duration)).padStart(6)}  ${pieces}`);
      }
    }
  }
  console.log(`JSON ${JSON.stringify(result)}`);
});
