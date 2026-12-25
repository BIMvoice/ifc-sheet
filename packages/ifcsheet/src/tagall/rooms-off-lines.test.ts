/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * A room's name, a room's dimension figure and a door's or window's tag on a plan have no line running through it that its room has space beside: neither a dashed one (the roof's outline over
 * the demo's top floor) nor the cut line of a section, which the sheet draws from the project's sections and the plan's drawing does
 * not hold. The name of the demo's lift has no such space: it is 1.65 m wide
 * and two sections run through it. A figure is on no solid line either (FZK's 11.40 stood on the attic's roof).
 */

import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { ALL_CHOICES } from '../annotate/choices.js';
import { annotateSetHeadless } from '../annotate/headless.js';
import { sectionLineMarks } from '../cross-ref/section-lines.js';
import { generateDefaultSet } from '../default-set.js';
import { tableMeasure } from '../dimall/measure.js';
import { generateViewDrawings, openModel } from '../headless.js';
import { textRectOf } from '../labels/label-attach.js';
import type { AnnotationShape } from '../draft-types.js';
import { dimensionLayout } from '../dimension-figure.js';
import { figureUp } from '../figure-layout.js';
import { growRect, type Rect } from '../labels/label-geometry.js';
import { textBlock } from '../text-block.js';
import { storeyFloorsOf } from '../plan-projection.js';
import { wrapWidthEm } from '../text-wrap.js';
import { terrainMeshesOf } from '../view-drawings.js';
import { segmentHitsRect } from './room-outside.js';
import { MARK_TYPE_ID, ROOM_TYPE_ID } from './types.js';

const VIEWER = new URL('../../../../apps/viewer/', import.meta.url);
const WASM = fileURLToPath(new URL('../../../wasm/pkg/ifc-lite_bg.wasm', import.meta.url));
/** The rooms with no place beside the lines, by the first line of their tag. */
const NO_ROOM: ReadonlySet<string> = new Set(['Lift']);
const MODELS = ['public/samples/bloc-p4.ifc', 'src/test/__fixtures__/AC20-FZK-Haus.ifc'].map((p) => fileURLToPath(new URL(p, VIEWER)));

type Dim = Extract<AnnotationShape, { type: 'dimension' }>;
type Text = Extract<AnnotationShape, { type: 'text' }>;

/** The glyph box of a dimension's figure, on a plan. */
function figureBox(shape: Dim): Rect {
  const h = shape.height, l = dimensionLayout(shape, { extGap: 0.4 * h, extOver: 0.6 * h }, { up: -1, right: 1 });
  const along = { x: Math.cos(l.textAngle), y: Math.sin(l.textAngle) }, up = figureUp(along, -1, 1), w = textBlock(l.label, h).outer.x1 / 2;
  const at = ([-w, w].flatMap((s) => [0.3, 1.02].map((t) => ({ x: l.textAt.x + along.x * s + up.x * t * h, y: l.textAt.y + along.y * s + up.y * t * h }))));
  return { x0: Math.min(...at.map((p) => p.x)), y0: Math.min(...at.map((p) => p.y)), x1: Math.max(...at.map((p) => p.x)), y1: Math.max(...at.map((p) => p.y)) };
}
/** A framed tag without the fifth of its height at its edge: a line along its frame does not run through it. */
const tagInside = (r: Rect): Rect => growRect(r, -0.2 * (r.y1 - r.y0));

for (const path of MODELS) {
  const missing = !existsSync(path) ? `${path} not found` : !existsSync(WASM) ? 'wasm bundle not built: run `pnpm build:wasm:fetch`' : null;
  if (missing) console.warn(`[ifcsheet] skipping the room names off lines test: ${missing}`);
  describe.skipIf(missing !== null)(`the names, figures and tags on the plans of ${path.split('/').pop()}`, () => {
    it('stand on no dashed line and on no section line', async () => {
      const model = await openModel(new Uint8Array(readFileSync(path)));
      const set = generateDefaultSet(model, { now: 0 })!;
      const plans = set.document.views.filter((v) => v.kind === 'plan');
      // Drawn as the run draws them: without the model's data the attic plan would show its rafters.
      const drawings = await generateViewDrawings(plans, model.buildingMeshes, set.levels, model.extent!, undefined, undefined, storeyFloorsOf(model.buildingMeshes, model.dataStore?.spatialHierarchy), terrainMeshesOf(model.meshes, model.dataStore), model.dataStore);
      const { all } = await annotateSetHeadless({ model, set, choices: ALL_CHOICES });
      let names = 0, cutLines = 0;
      const kinds = { figure: 0, tag: 0 };
      const struck: string[] = [];
      for (const v of plans) {
        const drawing = drawings.get(v.id)!;
        const dashed = drawing.lines.filter((l) => l.visibility === 'hidden' && l.ifcType !== 'IfcSpace').map((l) => ({ a: l.line.start, b: l.line.end }));
        // The section lines as the sheet draws them, from its own drawing of the marks.
        const cuts = sectionLineMarks({ measure: tableMeasure, planViewId: v.id, layerId: '0', views: set.document.views, drafts: [], bounds: drawing.bounds, paperUnit: 0.1, factor: 1, plane: drawing.config.plane })
          .parts.flatMap((d) => (d.params['o.lineType'] === 'dashdot' && d.shape.type === 'line' ? [d.shape] : []));
        const solid = drawing.lines.filter((l) => l.visibility !== 'hidden' && l.ifcType !== 'IfcSpace').map((l) => ({ a: l.line.start, b: l.line.end }));
        cutLines += cuts.length;
        for (const d of all.filter((x) => x.viewId === v.id)) {
          const isFigure = d.shape.type === 'dimension' && String(d.params.dimAll).startsWith('room:');
          if (!isFigure && d.params.atype !== MARK_TYPE_ID) continue;
          kinds[isFigure ? 'figure' : 'tag']++;
          const box = isFigure ? figureBox(d.shape as Dim) : tagInside(textRectOf(d.shape as Text, -1, wrapWidthEm));
          for (const [what, lines] of [['dashed', dashed], ['section', cuts], ...(isFigure ? [['solid', solid] as const] : [])] as const) if (lines.some((l) => segmentHitsRect(box, l.a, l.b))) struck.push(`${v.name}: ${isFigure ? 'a figure' : (d.shape as Text).text} (${what})`);
        }
        for (const d of all.filter((x) => x.viewId === v.id && x.params.atype === ROOM_TYPE_ID)) {
          if (d.shape.type !== 'text') continue;
          const name = d.shape.text.split('\n')[0]!;
          if (NO_ROOM.has(name)) continue;
          names++;
          const box = textRectOf(d.shape, -1, wrapWidthEm); // As wide as the PDF prints it.
          for (const [what, lines] of [['dashed', dashed], ['section', cuts]] as const) if (lines.some((l) => segmentHitsRect(box, l.a, l.b))) struck.push(`${v.name}: ${name} (${what})`);
        }
      }
      expect(names).toBeGreaterThan(0);
      expect(cutLines).toBeGreaterThan(0);
      expect(Math.min(kinds.figure, kinds.tag)).toBeGreaterThan(10);
      expect(struck).toEqual([]);
    }, 120_000);
  });
}
