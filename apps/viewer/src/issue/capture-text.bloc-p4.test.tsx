/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * `capture-text.fzk.test.tsx` on a larger model: every sheet of bloc-p4's default set, annotated, has the same SVG
 * text written with no element in the page (`paper: 'text'`) as read from React's paper. Only React's generated ids
 * are normalised; each way styles and pens from cold.
 */

import '@/test/setup-dom.js';
import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { publishDrawingRuntime } from '@/lib/drawing/drawing-runtime';
import { useProjectStore } from '@/project/project-store';
import { useViewerStore } from '@/store';
import { drawingsFromCold, firstDifference, hasDrawing, inPage, layOutAnnotatedSet, withoutGeneratedIds } from '@/test/annotated-set-fixture';
import { loadPlanModel, planModelMissing, type LoadedPlanModel } from '@/test/discipline-plan-fixture';
import { captureSheets, type CaptureOptions } from './capture.js';

const BLOC = fileURLToPath(new URL('../../public/samples/bloc-p4.ifc', import.meta.url));
const LONG = { timeout: 30 * 60 * 1000 };

type TextHow = Parameters<NonNullable<CaptureOptions['onText']>>[1];

describe('a sheet written as text is the sheet drawn by React, on bloc-p4', { skip: planModelMissing(BLOC) }, () => {
  let model: LoadedPlanModel;
  before(async () => {
    model = await loadPlanModel(BLOC);
    const geometryResult = [...useViewerStore.getState().models.values()][0].geometryResult;
    publishDrawingRuntime({ geometryResult, sourceCoordinateInfo: undefined, generateDrawing: async () => {}, isRegenerating: false });
  }, LONG);
  after(() => publishDrawingRuntime(null));

  it('every sheet of the annotated set has the same SVG text either way', LONG, async () => {
    await layOutAnnotatedSet(model, false);
    assert.deepEqual((await captureSheets(useProjectStore.getState().sheets)).failed, []);
    drawingsFromCold();
    const sheets = useProjectStore.getState().sheets;
    const how = new Map<string, TextHow>();
    const papersInPage: number[] = [];
    const text = await captureSheets(sheets, { paper: 'text', onText: (sheet, h) => { how.set(sheet.id, h); papersInPage.push(inPage()[0]); } });
    drawingsFromCold();
    const react = await captureSheets(sheets, { paper: 'react' });
    assert.deepEqual([text.failed, react.failed], [[], []]);

    const different: string[] = [];
    for (const sheet of sheets) {
      const a = text.svgs.get(sheet.id);
      const b = react.svgs.get(sheet.id);
      assert.ok(a && b, `${sheet.number} was drawn both ways`);
      const difference = firstDifference(withoutGeneratedIds(a), withoutGeneratedIds(b));
      if (difference) different.push(`${sheet.number} ${sheet.name}: ${difference}`);
    }
    assert.deepEqual(different, [], `${different.length} of ${sheets.length} sheets differ`);

    assert.equal(how.size, sheets.length, 'every sheet was written as text');
    const sentBack = sheets.filter((s) => 'needsReact' in how.get(s.id)!).map((s) => `${s.number}: ${(how.get(s.id) as { needsReact: string }).needsReact}`);
    assert.deepEqual(sentBack, [], 'no sheet of this set needs the page');
    assert.deepEqual(papersInPage.filter((n) => n !== 0), [], 'no paper was in the page');
    assert.ok(sheets.filter(hasDrawing).length >= 3, 'sheets with a drawing');
  });
});
