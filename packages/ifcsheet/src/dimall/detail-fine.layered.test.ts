/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * DIMALL on a 1:20 detail of a section through a layered exterior wall with a window (`__fixtures__/layered-wall-window.ifc`, wall #48,
 * its layers put in the order plaster 0.04, brick 0.14, insulation 0.12 so the structure stands inside the wall). The crop shows the wall
 * from below the floor to under its top, so neither end of the wall's lower piece stands free (the floor's end runs out of the crop, the
 * other stops at the window): before 1:20 details were dimensioned across the wall, its layers were left out. Now the chain across the
 * wall equals the IFC's layer set, its overall the sum, the brick is located from the plaster face, everything stands in the crop and no
 * two figures overlap. FZK-Haus has no wall of more than one layer, hence this fixture.
 */

import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import { ALL_CHOICES } from '../annotate/choices.js';
import { annotateSetHeadless, type HeadlessAnnotateResult } from '../annotate/headless.js';
import { generateDefaultSet, type DefaultSet } from '../default-set.js';
import type { ProjectView, SectionProjectView } from '../document.js';
import type { DraftEntity } from '../draft-types.js';
import { dimensionLayout } from '../dimension-figure.js';
import { openModel, type OpenedModel } from '../headless.js';
import { sectionPlaneThrough } from '../section-plane.js';
import { textBoxOf } from '../text-leader.js';
import { structureOf } from './detail-plan.js';
import { tableMeasure } from './measure.js';

const FIXTURE = fileURLToPath(new URL('../__fixtures__/layered-wall-window.ifc', import.meta.url));
const WASM = fileURLToPath(new URL('../../../wasm/pkg/ifc-lite_bg.wasm', import.meta.url));
const missing = existsSync(WASM) || process.env.CI ? null : 'wasm bundle not built: run `pnpm build:wasm:fetch`';
if (missing) console.warn(`[ifcsheet] skipping the 1:20 layered wall detail test: ${missing}`);

const WALL = 48;
const STEP = readFileSync(FIXTURE, 'utf8').replace('IFCMATERIALLAYERSET((#53,#54,#55)', 'IFCMATERIALLAYERSET((#55,#53,#54)');

/** The layer thicknesses of the wall's set, in the set's order, read from the file's text. */
const layerThicknesses = (step: string): number[] => {
  const set = step.match(/IFCMATERIALLAYERSET\(\(([^)]*)\)/)![1];
  return set.split(',').map((l) => Number(step.match(new RegExp(`${l.trim()}=IFCMATERIALLAYER\\(#\\d+,([0-9.]+)`))![1]));
};

type Dim = Extract<DraftEntity['shape'], { type: 'dimension' }>;
const dimsOf = (r: HeadlessAnnotateResult, viewId: string) => r.all.filter((d): d is DraftEntity & { shape: Dim } => d.viewId === viewId && d.shape.type === 'dimension');
const length = (d: Dim) => Math.hypot(d.b.x - d.a.x, d.b.y - d.a.y);
const stampKey = (d: DraftEntity) => String(d.params.dimAll).split('|')[0];
/** Spans of a string in order across the wall (drawing x). */
const spans = (ds: readonly (DraftEntity & { shape: Dim })[]) => [...ds].sort((p, q) => Math.min(p.shape.a.x, p.shape.b.x) - Math.min(q.shape.a.x, q.shape.b.x)).map((d) => length(d.shape));

describe('where a detail locates the structural layer', () => {
  it('from the nearer face to the thickest layer, only where it stands inside the element and is the only one that thick', () => {
    expect(structureOf([0, 0.04, 0.18, 0.3])).toEqual([0, 0.04, 0.18]);
    expect(structureOf([0, 0.12, 0.26, 0.3])).toEqual([0.12, 0.26, 0.3]);
    expect(structureOf([0, 0.14, 0.26, 0.3])).toBeNull();
    expect(structureOf([0, 0.1, 0.2, 0.3])).toBeNull();
    expect(structureOf([0, 0.1, 0.3])).toBeNull();
  });
});

describe.skipIf(missing !== null)('DIMALL on a 1:20 detail of a section through a layered wall', () => {
  let model: OpenedModel;
  let set: DefaultSet;
  let section: SectionProjectView;
  const crop = { min: { x: 0.2, y: -0.3 }, max: { x: 1.8, y: 2.4 } };
  const detailOf = (scale: number) => ({ ...section, id: `detail-${scale}`, name: 'Detail 1', scale, detail: { of: section.id, ...crop, number: 1 } }) as ProjectView;
  const run = (view: ProjectView) => annotateSetHeadless({ model, set: { ...set, document: { ...set.document, views: [...set.document.views, section, view] } }, choices: ALL_CHOICES, viewIds: new Set([view.id]), newId: (() => { let n = 0; return () => `d${++n}`; })() });

  beforeAll(async () => {
    model = await openModel(new TextEncoder().encode(STEP));
    const made = generateDefaultSet(model, { now: 0 });
    if (!made || !model.extent) throw new Error('no set: the model has no extent');
    set = made;
    // Across the wall through the window (x 2 to 2.6), looking toward -x, as the SECTION command makes one.
    const custom = sectionPlaneThrough({ x: 2.3, y: 0, z: 1 }, { x: 2.3, y: 0, z: -1 }, { x: 1.3, y: 0, z: 0 })!;
    section = { id: 'section', name: 'S', kind: 'section', createdAt: 0, scale: 50, plane: { axis: 'front', offset: custom.distance, flipped: false, custom } };
  }, 120_000);

  it('chains the wall across its layers as the IFC gives them, with the overall and the structure located from a face, inside the crop and no figure on another', async () => {
    const layers = layerThicknesses(STEP);
    expect(layers).toEqual([0.04, 0.14, 0.12]);
    const view = detailOf(20);
    const dims = dimsOf(await run(view), view.id);
    const of = (kind: string) => dims.filter((d) => stampKey(d).startsWith(`${kind}:`) && stampKey(d).endsWith(`@${WALL}`));
    const chain = spans(of('layers')), overall = spans(of('thickness')), structure = spans(of('structure'));
    console.log(`measure: wall #${WALL} layers ${JSON.stringify(layers)}, chain ${JSON.stringify(chain.map((v) => +v.toFixed(4)))}, overall ${JSON.stringify(overall.map((v) => +v.toFixed(4)))}, structure ${JSON.stringify(structure.map((v) => +v.toFixed(4)))}`);
    expect(chain).toHaveLength(layers.length);
    chain.forEach((v, i) => expect(Math.abs(v - layers[i]), `layer ${i}`).toBeLessThanOrEqual(0.0005));
    expect(overall).toHaveLength(1);
    expect(Math.abs(overall[0] - chain.reduce((a, b) => a + b, 0))).toBeLessThanOrEqual(0.0005);
    expect(Math.abs(overall[0] - 0.3)).toBeLessThanOrEqual(0.0005);
    // The brick (the thickest layer) stands 0.04 from the plaster face and is 0.14 thick.
    expect(structure.map((v) => +v.toFixed(3))).toEqual([0.04, 0.14]);

    const inside = (p: { x: number; y: number }) => p.x >= crop.min.x - 1e-6 && p.x <= crop.max.x + 1e-6 && p.y >= crop.min.y - 1e-6 && p.y <= crop.max.y + 1e-6;
    const figures = dims.map((d) => {
      const l = dimensionLayout(d.shape, {}, tableMeasure.frame, tableMeasure.widthOf);
      const pts = [d.shape.a, d.shape.b, d.shape.at, l.textAt, ...l.lines.flatMap((x) => [x.a, x.b])];
      expect(pts.every(inside), `${d.params.dimAll} stands in the crop`).toBe(true);
      const box = textBoxOf(l.textAt, l.label, d.shape.height, l.textAngle, undefined, tableMeasure.frame.up, tableMeasure.widthOf, l.textAlign ?? 'center');
      const xs = box.map((p) => p.x), ys = box.map((p) => p.y);
      const b = { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
      expect(inside({ x: b.x0, y: b.y0 }) && inside({ x: b.x1, y: b.y1 }), `the figure of ${d.params.dimAll} stands in the crop`).toBe(true);
      return { key: String(d.params.dimAll), b };
    });
    for (let i = 0; i < figures.length; i++) {
      for (let j = i + 1; j < figures.length; j++) {
        const [a, b] = [figures[i].b, figures[j].b];
        const over = a.x0 < b.x1 - 1e-6 && b.x0 < a.x1 - 1e-6 && a.y0 < b.y1 - 1e-6 && b.y0 < a.y1 - 1e-6;
        expect(over, `${figures[i].key} and ${figures[j].key} overlap`).toBe(false);
      }
    }
    // No string's line runs over another's: two strings across the wall stand at least a text height apart where they overlap along it.
    const lines = dims.map((d) => {
      const s = d.shape, l = Math.hypot(s.b.x - s.a.x, s.b.y - s.a.y), sign = s.b.x - s.a.x < -1e-9 || (Math.abs(s.b.x - s.a.x) <= 1e-9 && s.b.y < s.a.y) ? -1 : 1;
      const u = { x: (sign * (s.b.x - s.a.x)) / l, y: (sign * (s.b.y - s.a.y)) / l }, n = { x: -u.y, y: u.x };
      // The line stands where the dimension's `at` is, across the measured direction.
      const across = s.at.x * n.x + s.at.y * n.y;
      const [p, q] = [s.a.x * u.x + s.a.y * u.y, s.b.x * u.x + s.b.y * u.y];
      return { key: stampKey(d), horizontal: Math.abs(u.x) > Math.abs(u.y), across, lo: Math.min(p, q), hi: Math.max(p, q), h: s.height };
    });
    for (const a of lines) {
      for (const b of lines) {
        if (a.key >= b.key || a.horizontal !== b.horizontal || Math.min(a.hi, b.hi) - Math.max(a.lo, b.lo) <= 1e-6) continue;
        expect(Math.abs(a.across - b.across), `the lines of ${a.key} and ${b.key}`).toBeGreaterThanOrEqual(a.h * 0.99);
      }
    }
  }, 120_000);

  it('at 1:50 locates no structure and lays no chain across the wall, as before', async () => {
    const view = detailOf(50);
    const keys = dimsOf(await run(view), view.id).map(stampKey);
    expect(keys.filter((k) => k.startsWith('structure:') || k.includes(':across,'))).toEqual([]);
  }, 120_000);
});
