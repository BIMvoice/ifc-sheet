/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * A room tag keeps clear of the door leaves and swings of its plan. Measured on the demo model bloc-p4, plan "Parter": the tag
 * "Baie ap.1 4.01 m²" lay across that bathroom's door leaf. The door's own mark stands at the room's deepest point, so the tag
 * "spilt" to the nearest place clear of the texts, and that place was on the swing: the spill looked at texts only, never at the
 * door symbols the plan hands TAGALL as obstacles. Through the engine's TAGALL as `ifcsheet build --annotate` runs it.
 */

import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import type { ALL_CHOICES } from '../annotate/choices.js';
import { annotateSetHeadless } from '../annotate/headless.js';
import { annotationRects } from '../dimall/annotation-rects.js';
import { tableMeasure } from '../dimall/measure.js';
import { generateDefaultSet, type DefaultSet } from '../default-set.js';
import type { DraftEntity, DraftShape } from '../draft-types.js';
import { AXIS_NAME, annotationFrameOf } from '../drawing-frame.js';
import { openModel, sectionConfigFor, type OpenedModel } from '../headless.js';
import { DEFAULT_JOINERY_MAPPING } from '../joinery-mapping.js';
import { symbolShapes } from '../opening-symbols.js';
import { planOpeningSymbols } from '../plan-openings.js';
import { ROOM_TYPE_ID } from './types.js';

const BLOC = fileURLToPath(new URL('../../../../apps/viewer/public/samples/bloc-p4.ifc', import.meta.url));
const WASM = fileURLToPath(new URL('../../../wasm/pkg/ifc-lite_bg.wasm', import.meta.url));
const missing = !existsSync(WASM) ? 'wasm bundle not built: run `pnpm build:wasm:fetch`' : null;
if (missing) console.warn(`[ifcsheet] skipping the room tags clear of door swings test: ${missing}`);

const TAGS = { plan: ['tagall'], elevation: [], section: [] } as unknown as typeof ALL_CHOICES;

type Rect = { x0: number; y0: number; x1: number; y1: number };
type Seg = [number, number, number, number];

/** The straight pieces of a stroke; an arc as 24 chords. */
function segmentsOf(sh: DraftShape): Seg[] {
  if (sh.type === 'line') return [[sh.a.x, sh.a.y, sh.b.x, sh.b.y]];
  if (sh.type === 'polyline') {
    const out: Seg[] = sh.pts.slice(1).map((p, i) => [sh.pts[i]!.x, sh.pts[i]!.y, p.x, p.y]);
    if (sh.closed) out.push([sh.pts.at(-1)!.x, sh.pts.at(-1)!.y, sh.pts[0]!.x, sh.pts[0]!.y]);
    return out;
  }
  if (sh.type !== 'arc') return [];
  const sweep = (((sh.end - sh.start) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI) || 2 * Math.PI;
  const at = (i: number): [number, number] => [sh.c.x + sh.r * Math.cos(sh.start + (sweep * i) / 24), sh.c.y + sh.r * Math.sin(sh.start + (sweep * i) / 24)];
  return Array.from({ length: 24 }, (_, i) => [...at(i), ...at(i + 1)] as Seg);
}

/** Whether the segment touches the box (Liang-Barsky). */
function touches(r: Rect, [ax, ay, bx, by]: Seg): boolean {
  let t0 = 0, t1 = 1;
  for (const [p, q] of [[ax - bx, ax - r.x0], [bx - ax, r.x1 - ax], [ay - by, ay - r.y0], [by - ay, r.y1 - ay]] as const) {
    if (p === 0) { if (q < 0) return false; continue; }
    const t = q / p;
    if (p < 0) { if (t > t1) return false; t0 = Math.max(t0, t); } else { if (t < t0) return false; t1 = Math.min(t1, t); }
  }
  return true;
}

const overlap = (a: Rect, b: Rect): boolean => Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0) > 1e-6 && Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0) > 1e-6;

describe.skipIf(missing !== null)('room tags clear of the door leaves and swings (bloc-p4)', () => {
  let model: OpenedModel;
  let set: DefaultSet;
  let drafts: readonly DraftEntity[];

  beforeAll(async () => {
    expect(existsSync(BLOC), `${BLOC} is committed; a missing file is a broken checkout`).toBe(true);
    model = await openModel(new Uint8Array(readFileSync(BLOC)));
    set = generateDefaultSet(model, { now: 0 })!;
    drafts = (await annotateSetHeadless({ model, set, choices: TAGS })).all;
  }, 300_000);

  const textOf = (d: DraftEntity) => (d.shape.type === 'text' ? d.shape.text : '');
  const rectsFor = (plane: { axis: keyof typeof AXIS_NAME }) => annotationRects({ ...tableMeasure, frame: { ...tableMeasure.frame, ...annotationFrameOf(AXIS_NAME[plane.axis]) } });

  it('puts no room tag over a stroke of a door or window symbol, on any plan (the ground floor\'s Baie was one)', () => {
    const sources = { live: { dataStore: model.dataStore!, view: null }, project: { joineryTypes: [], joineryMapping: DEFAULT_JOINERY_MAPPING }, frame: model.coordinateInfo };
    const crossed: string[] = [];
    let checked = 0;
    for (const view of set.document.views) {
      if (view.kind !== 'plan') continue;
      const plane = sectionConfigFor(view, set.levels, model.extent!)!.plane;
      const rectsOf = rectsFor(plane);
      const strokes = planOpeningSymbols(model.buildingMeshes, plane, sources, undefined, view.level).flatMap((s) => symbolShapes(s).flatMap(segmentsOf));
      for (const d of drafts.filter((e) => e.viewId === view.id && e.params.atype === ROOM_TYPE_ID && e.shape.type === 'text')) {
        checked++;
        const box = rectsOf([{ ...d, shape: { ...d.shape, leader: undefined } as DraftEntity['shape'] }])[0]!;
        if (strokes.some((s) => touches(box, s))) crossed.push(`${view.name}: ${textOf(d).replace(/\n/g, ' ')}`);
      }
    }
    expect(checked, 'the plans have room tags').toBeGreaterThan(0);
    expect(crossed).toEqual([]);
  });

  it('keeps the ground floor\'s "Baie ap.1" inside its bathroom and off the door\'s mark', () => {
    const view = set.document.views.find((v) => v.kind === 'plan' && v.level.name === 'Parter')!;
    const rectsOf = rectsFor(sectionConfigFor(view, set.levels, model.extent!)!.plane);
    const onView = drafts.filter((d) => d.viewId === view.id);
    const baie = onView.find((d) => textOf(d).startsWith('Baie ap.1'))!;
    const box = rectsOf([{ ...baie, shape: { ...baie.shape, leader: undefined } as DraftEntity['shape'] }])[0]!;
    // The bathroom's footprint on the plan: x 0.30 to 2.61 m, y -6.70 to -4.96 m.
    const bath = { x0: 0.3, y0: -6.7, x1: 2.6075, y1: -4.9625 };
    expect(box.x0).toBeGreaterThanOrEqual(bath.x0 - 1e-6);
    expect(box.x1).toBeLessThanOrEqual(bath.x1 + 1e-6);
    expect(box.y0).toBeGreaterThanOrEqual(bath.y0 - 1e-6);
    expect(box.y1).toBeLessThanOrEqual(bath.y1 + 1e-6);
    const texts = onView.filter((d) => d !== baie && d.shape.type === 'text').map((d) => rectsOf([{ ...d, shape: { ...d.shape, leader: undefined } as DraftEntity['shape'] }])[0]!);
    expect(texts.filter((r) => overlap(r, box)), 'no other text of the view lies under the tag').toEqual([]);
  });
});
