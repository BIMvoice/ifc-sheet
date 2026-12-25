/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * A door's or window's tag on an elevation stands on no line the drawing shows. The marks kept off the other openings only, so the
 * demo's storey and corner lines and window frames ran through most of its facades' tags. The windows of one column, alike on every
 * floor, have their tags alike too: those of the demo's top and ground floors stood above and below, the others beside.
 *
 * One window of the demo has no clear place: W3 on the north, two panes each narrower than the tag, the walls' joint closer than the tag
 * is wide on both sides and too little between the floors. Its tag stands on the joint beside it, on every floor alike, and hides it.
 */

import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { ALL_CHOICES } from '../annotate/choices.js';
import { annotateSetHeadless } from '../annotate/headless.js';
import { generateDefaultSet } from '../default-set.js';
import { AXIS_NAME, annotationFrameOf } from '../drawing-frame.js';
import { generateViewDrawings, openModel } from '../headless.js';
import { textRectOf } from '../labels/label-attach.js';
import { ringBounds } from '../labels/label-geometry.js';
import { viewElements } from '../labels/view-elements.js';
import { segmentHitsRect } from './room-outside.js';
import { MARK_TYPE_ID } from './types.js';

const VIEWER = new URL('../../../../apps/viewer/', import.meta.url);
const WASM = fileURLToPath(new URL('../../../wasm/pkg/ifc-lite_bg.wasm', import.meta.url));
/** Tags with no clear place, by view and mark: they hide the line they stand on. */
const NO_ROOM: ReadonlySet<string> = new Set(['North Elevation: W3']);
const MODELS = ['public/samples/bloc-p4.ifc', 'src/test/__fixtures__/AC20-FZK-Haus.ifc'].map((p) => fileURLToPath(new URL(p, VIEWER)));

for (const path of MODELS) {
  const missing = !existsSync(path) ? `${path} not found` : !existsSync(WASM) ? 'wasm bundle not built: run `pnpm build:wasm:fetch`' : null;
  if (missing) console.warn(`[ifcsheet] skipping the marks off lines test: ${missing}`);
  describe.skipIf(missing !== null)(`the tags on the elevations of ${path.split('/').pop()}`, () => {
    it('stand on no line, and alike down a column of windows', async () => {
      const model = await openModel(new Uint8Array(readFileSync(path)));
      const set = generateDefaultSet(model, { now: 0 })!;
      const views = set.document.views.filter((v) => v.kind === 'elevation');
      const drawings = await generateViewDrawings(views, model.buildingMeshes, set.levels, model.extent!);
      const { all } = await annotateSetHeadless({ model, set, choices: { ...ALL_CHOICES, dimall: false, levelall: false } as typeof ALL_CHOICES, viewIds: new Set(views.map((v) => v.id)) });
      let marks = 0;
      const struck: string[] = [], uneven: string[] = [];
      for (const v of views) {
        const drawing = drawings.get(v.id)!;
        const ringOf = new Map(viewElements(drawing).map((e) => [model.dataStore.entities.getGlobalId(e.renderId), ringBounds(e.ring)]));
        const lines = drawing.lines.filter((l) => l.visibility !== 'hidden');
        const columns = new Map<string, Set<string>>();
        for (const d of all.filter((x) => x.viewId === v.id && x.params.atype === MARK_TYPE_ID)) {
          if (d.shape.type !== 'text' ) continue;
          marks++;
          const { up, right } = annotationFrameOf(AXIS_NAME[drawing.config.plane.axis]);
          const box = textRectOf(d.shape, up, undefined, right);
          const name = `${v.name}: ${d.shape.text}`;
          const onLine = lines.some((l) => segmentHitsRect(box, l.line.start, l.line.end));
          if (onLine && !(NO_ROOM.has(name) && d.shape.mask)) struck.push(name);
          if (!onLine && d.shape.mask) struck.push(`${name}: hides nothing`);
          if (NO_ROOM.has(name) && d.shape.leader) struck.push(`${name}: far off on a leader`);
          const own = ringOf.get(String(d.params.labelOf))!;
          const column = [own.x0, own.x1, own.y1 - own.y0].map((n) => n.toFixed(2)).join(' ');
          columns.set(column, (columns.get(column) ?? new Set()).add([box.x0 - own.x0, box.y0 - own.y0].map((n) => n.toFixed(1)).join(' ')));
        }
        for (const [column, places] of columns) if (places.size > 1) uneven.push(`${v.name}: ${column}: ${[...places].join(' / ')}`);
      }
      expect(marks).toBeGreaterThan(0);
      expect(struck).toEqual([]);
      expect(uneven).toEqual([]);
    }, 120_000);
  });
}

const BLOC = MODELS[0];
describe.skipIf(!existsSync(BLOC) || !existsSync(WASM))('the tags on the sections of bloc-p4.ifc', () => {
  it('have no leader over a name; the stair window behind the shaft its name fills has no tag', async () => {
    const model = await openModel(new Uint8Array(readFileSync(BLOC)));
    const set = generateDefaultSet(model, { now: 0 })!;
    const views = set.document.views.filter((v) => v.kind === 'section');
    const { all } = await annotateSetHeadless({ model, set, choices: { ...ALL_CHOICES, dimall: false, levelall: false } as typeof ALL_CHOICES, viewIds: new Set(views.map((v) => v.id)) });
    const drawings = await generateViewDrawings(views, model.buildingMeshes, set.levels, model.extent!);
    const over: string[] = [];
    const tags: Record<string, number> = {};
    for (const v of views) {
      const { up, right } = annotationFrameOf(AXIS_NAME[drawings.get(v.id)!.config.plane.axis]);
      const texts = all.filter((d) => d.viewId === v.id && d.shape.type === 'text');
      for (const d of texts) {
        if (d.shape.type !== 'text' || d.params.atype !== MARK_TYPE_ID) continue;
        const key = `${v.name}: ${d.shape.text}`;
        tags[key] = (tags[key] ?? 0) + 1;
        const { leader } = d.shape, box = textRectOf(d.shape, up, undefined, right);
        const from = { x: (box.x0 + box.x1) / 2, y: (box.y0 + box.y1) / 2 };
        if (leader && texts.some((t) => t !== d && t.shape.type === 'text' && segmentHitsRect(textRectOf(t.shape, up, undefined, right), from, leader))) over.push(key);
      }
    }
    expect(over).toEqual([]);
    expect(tags['Section B-B: W4']).toBeUndefined();
    expect(tags['Section B-B: D1']).toBe(25);
  }, 120_000);
});
