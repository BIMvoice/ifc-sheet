/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * A sheet's SVG text written with no element in the page (`CaptureOptions.paper: 'text'`, `capture-text.ts`) is the
 * text of the paper React draws into the page, on every sheet of AC20-FZK-Haus's default set, annotated (dimensions,
 * level marks, room tags), with a schedule of every kind, the urban indicators, a legend, a revision cloud on a plan
 * and one on a sheet, a sheet note, and a 3D view printed as a picture. Each sheet's text is compared whole.
 *
 * What is normalised, and nothing else: the ids React generates (`useId`), as in `capture-parity.fzk.test.tsx`.
 * Each way styles and pens from cold (the drawings are given as new objects before each).
 *
 * More cases: a Cancel stops the issue where it comes (while a value is worked out between two runs of the paper,
 * while the paper settles, while its text is written); a paper holding something the writer does not write is drawn
 * in slices, and the capture says so; and the capture's own check of a text against React's paper in the same page
 * (`checkText`, what the measure in the browser asks for).
 *
 * Not on this set, so not compared here: road drawings, a site plan with its key plan, pictures and DXF linework under
 * a view, a colour scheme's hatch and coloured surfaces.
 */

import '@/test/setup-dom.js';
import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { publishDrawingRuntime } from '@/lib/drawing/drawing-runtime';
import { useProjectStore } from '@/project/project-store';
import type { ProjectSheet } from '@/project/types';
import { useViewerStore } from '@/store';
import { drawingsFromCold, firstDifference, hasDrawing, inPage, layOutAnnotatedSet, withoutGeneratedIds } from '@/test/annotated-set-fixture';
import { FZK_HAUS, loadPlanModel, planModelMissing, type LoadedPlanModel } from '@/test/discipline-plan-fixture';
import { LOGO_FIELD } from '@/project/title-block';
import { captureSheets, type CaptureOptions } from './capture.js';

type TextHow = Parameters<NonNullable<CaptureOptions['onText']>>[1];

describe('a sheet written as text is the sheet drawn by React, on AC20-FZK-Haus', { skip: planModelMissing(FZK_HAUS) }, () => {
  let model: LoadedPlanModel;
  before(async () => {
    model = await loadPlanModel(FZK_HAUS);
    const geometryResult = [...useViewerStore.getState().models.values()][0].geometryResult;
    publishDrawingRuntime({ geometryResult, sourceCoordinateInfo: undefined, generateDrawing: async () => {}, isRegenerating: false });
  });
  after(() => publishDrawingRuntime(null));

  it('every sheet of the annotated set, with its schedules, legend, clouds, note and picture, has the same SVG text either way', async () => {
    await layOutAnnotatedSet(model, true);
    // Once first, so whatever drawing a sheet settles in the project (a sheet of plans sized to its plans) is settled before the two are compared.
    assert.deepEqual((await captureSheets(useProjectStore.getState().sheets)).failed, []);
    drawingsFromCold();
    const sheets = useProjectStore.getState().sheets;
    const how = new Map<string, TextHow>();
    const papersInPage: number[] = [];
    const text = await captureSheets(sheets, { paper: 'text', onText: (sheet, h) => { how.set(sheet.id, h); papersInPage.push(inPage()[0]); } });
    drawingsFromCold();
    const react = await captureSheets(sheets, { paper: 'react' });
    const settled = useProjectStore.getState().sheets === sheets ? '' : ' (the project\'s sheets changed while the two were drawn: the difference may be theirs)';
    assert.deepEqual([text.failed, react.failed], [[], []]);
    assert.ok(sheets.length >= 12, `a set with its schedules: ${sheets.map((s) => s.number).join(', ')}`);

    const different: string[] = [];
    for (const sheet of sheets) {
      const a = text.svgs.get(sheet.id);
      const b = react.svgs.get(sheet.id);
      assert.ok(a && b, `${sheet.number} was drawn both ways`);
      const difference = firstDifference(withoutGeneratedIds(a), withoutGeneratedIds(b));
      if (difference) different.push(`${sheet.number} ${sheet.name}: ${difference}`);
    }
    assert.deepEqual(different, [], `${different.length} of ${sheets.length} sheets differ${settled}`);

    // The text was written, not read from a paper that happened to be drawn the old way: every sheet reported, none
    // sent back to React, no paper in the page while any of them was written, and a sheet with a drawing had its
    // pens worked out between two runs and its line work written.
    assert.equal(how.size, sheets.length, 'every sheet was written as text');
    const sentBack = sheets.filter((s) => 'needsReact' in how.get(s.id)!).map((s) => `${s.number}: ${(how.get(s.id) as { needsReact: string }).needsReact}`);
    assert.deepEqual(sentBack, [], 'no sheet of this set needs the page');
    assert.deepEqual(papersInPage.filter((n) => n !== 0), [], 'no paper was in the page');
    const withDrawing = sheets.filter(hasDrawing);
    assert.ok(withDrawing.length >= 3, `sheets with a drawing: ${withDrawing.map((s) => s.number).join(', ')}`);
    for (const sheet of withDrawing) {
      const h = how.get(sheet.id)!;
      assert.ok(!('needsReact' in h) && (h.later.pens ?? 0) > 0 && h.passes >= 3 && h.steps >= 1, `${sheet.number}: ${JSON.stringify(h)}`);
      const d = [...(text.svgs.get(sheet.id) ?? '').matchAll(/<path\b[^>]*\sd="([^"]*)"/g)].map((m) => m[1].length);
      assert.ok(d.some((n) => n > 100), `${sheet.number}: its line work is in the text`);
    }
  });

  /** A sheet with a drawing, drawn once so what it settles in the project is settled; read again, since settling may replace it. */
  async function settledSheetWithDrawing(): Promise<ProjectSheet> {
    await layOutAnnotatedSet(model, true);
    const first = useProjectStore.getState().sheets.find(hasDrawing)!;
    assert.deepEqual((await captureSheets([first])).failed, []);
    return useProjectStore.getState().sheets.find((s) => s.id === first.id)!;
  }

  it('a Cancel while a sheet\'s text is being written stops the issue there: no text for the sheet, nothing left in the page, and the next is not started', async () => {
    const sheet = await settledSheetWithDrawing();
    const other = useProjectStore.getState().sheets.find((s) => s.id !== sheet.id)!;
    const before = inPage();
    const stop = new AbortController();
    const steps: string[] = [];
    const started: string[] = [];
    // A few nodes a step, so the sheet's text takes many; stopped at the third.
    const stopped = await captureSheets([sheet, other], {
      paper: 'text', signal: stop.signal, onSheet: (_place, _total, s) => void started.push(s.id),
      slices: { textNodes: 5, step: (label) => { steps.push(label); if (steps.filter((l) => l === 'text').length === 3) stop.abort(); } },
    });
    assert.equal(stopped.cancelled, true);
    assert.equal(steps.filter((l) => l === 'text').length, 3, 'the text went no further than the step the Cancel came at');
    assert.deepEqual([[...stopped.svgs.keys()], stopped.failed, started], [[], [], [sheet.id]], 'the sheet has no text and is not reported as failed; the next is not started');
    assert.deepEqual(inPage(), [0, before[1]], 'nothing of the capture is left in the page');
    // The same sheet written again, in the same small steps and not stopped, is whole: the text React's paper gives.
    const again: string[] = [];
    const whole = await captureSheets([sheet], { paper: 'text', slices: { textNodes: 5, step: (label) => void again.push(label) } });
    const react = await captureSheets([sheet], { paper: 'react' });
    assert.deepEqual([whole.failed, whole.cancelled, react.failed], [[], false, []]);
    assert.ok(again.filter((l) => l === 'text').length > 3, `${again.filter((l) => l === 'text').length} steps of text`);
    assert.equal(firstDifference(withoutGeneratedIds(whole.svgs.get(sheet.id)!), withoutGeneratedIds(react.svgs.get(sheet.id)!)), null);
  });

  for (const at of ['pens', 'settle'] as const) {
    it(`a Cancel ${at === 'pens' ? 'while a value is worked out between two runs of the paper' : 'while the paper settles'} stops the issue there: no text for the sheet, nothing left in the page, and the next is not started`, async () => {
      const sheet = await settledSheetWithDrawing();
      const other = useProjectStore.getState().sheets.find((s) => s.id !== sheet.id)!;
      drawingsFromCold();
      const before = inPage();
      const stop = new AbortController();
      const steps: string[] = [];
      const started: string[] = [];
      const texts: string[] = [];
      const stopped = await captureSheets([sheet, other], {
        paper: 'text', signal: stop.signal, onSheet: (_place, _total, s) => void started.push(s.id), onText: (s) => void texts.push(s.id),
        slices: { step: (label) => { steps.push(label); if (label === at) stop.abort(); } },
      });
      assert.equal(stopped.cancelled, true);
      assert.equal(steps.at(-1), at, `nothing went on after the step the Cancel came at: ${steps.join(' ')}`);
      assert.equal(steps.filter((l) => l === at).length, 1);
      assert.deepEqual([[...stopped.svgs.keys()], stopped.failed, started, texts], [[], [], [sheet.id], []], 'the sheet has no text and is not reported as failed; the next is not started');
      assert.deepEqual(inPage(), [0, before[1]], 'nothing of the capture is left in the page');
    });
  }

  it('the capture\'s own check draws a sheet written as text by React too, in the same page, and finds the two texts the same', async () => {
    const sheet = await settledSheetWithDrawing();
    const page = globalThis as { __ifcsheetPaperCheck?: boolean; __ifcsheetPaperReports?: unknown[] };
    const before = inPage();
    // Asked for as the measure in the browser asks: by the page.
    page.__ifcsheetPaperCheck = true;
    page.__ifcsheetPaperReports = [];
    try {
      const out = await captureSheets([sheet], { paper: 'text' });
      assert.deepEqual([out.failed, out.sentBack, out.compared, out.different], [[], [], 1, []]);
      assert.deepEqual(page.__ifcsheetPaperReports, [{ sheets: 1, written: 1, compared: 1, sentBack: [], different: [] }], 'the report is left where the measure reads it');
      assert.ok([...(out.svgs.get(sheet.id) ?? '').matchAll(/<path\b[^>]*\sd="([^"]*)"/g)].some((m) => m[1].length > 100), 'its line work is in the text');
    } finally {
      delete page.__ifcsheetPaperCheck;
      delete page.__ifcsheetPaperReports;
    }
    assert.deepEqual(inPage(), [0, before[1]], 'nothing of the capture is left in the page');
    // Not asked for: no sheet is drawn twice.
    const plain = await captureSheets([sheet], { paper: 'text' });
    assert.deepEqual([plain.compared, plain.different], [0, []]);
  });

  it('a paper holding something the writer does not write is drawn in slices instead, the capture says which and why, and it reads as React\'s', async () => {
    const sheet = await settledSheetWithDrawing();
    // A logo whose address React replaces with one of its own: the writer refuses to guess it.
    useProjectStore.setState((s) => ({ titleBlock: { ...s.titleBlock, [LOGO_FIELD]: 'javascript:void(0)' } }));
    const before = inPage();
    const how: TextHow[] = [];
    const inSlices: string[] = [];
    const text = await captureSheets([sheet], { paper: 'text', onText: (_sheet, h) => void how.push(h), onSliced: (s) => void inSlices.push(s.id) });
    assert.deepEqual(inPage(), [0, before[1]], 'nothing of the capture is left in the page');
    const react = await captureSheets([sheet], { paper: 'react' });
    assert.deepEqual([text.failed, react.failed, text.cancelled], [[], [], false]);
    assert.equal(how.length, 1);
    assert.ok('needsReact' in how[0] && /javascript/.test(how[0].needsReact), JSON.stringify(how[0]));
    assert.deepEqual(inSlices, [sheet.id], 'it was drawn in slices, not in one transition');
    assert.deepEqual(text.sentBack.map((b) => [b.sheet.id, /javascript/.test(b.reason)]), [[sheet.id, true]]);
    const a = text.svgs.get(sheet.id);
    const b = react.svgs.get(sheet.id);
    assert.ok(a && b, `${sheet.number} was drawn both ways`);
    assert.ok([...a.matchAll(/<path\b[^>]*\sd="([^"]*)"/g)].some((m) => m[1].length > 100), 'its line work is in the text');
    assert.equal(firstDifference(withoutGeneratedIds(a), withoutGeneratedIds(b)), null);
  });

  it('a set issued as DXF is drawn by React whatever is asked, and its DXF is written', async () => {
    await layOutAnnotatedSet(model, true);
    const sheet = useProjectStore.getState().sheets.find(hasDrawing)!;
    let asText = 0;
    const out = await captureSheets([sheet], { dxf: true, paper: 'text', onText: () => { asText++; } });
    assert.deepEqual(out.failed, []);
    assert.equal(asText, 0, 'the DXF reads the paper in the page: its text is not written without it');
    assert.ok((out.dxfs.get(sheet.id)?.length ?? 0) > 0 || (out.dxfViews.get(sheet.id)?.length ?? 0) > 0, 'the sheet has its DXF');
  });
});
