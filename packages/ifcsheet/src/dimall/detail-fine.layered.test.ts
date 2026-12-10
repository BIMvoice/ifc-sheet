/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * DIMALL on a 1:20 detail of a section through a layered exterior wall with a window (`__fixtures__/layered-wall-window.ifc`, wall #48,
 * its layers put in the order plaster 0.04, brick 0.14, insulation 0.12 so the structure stands inside the wall). The crop shows the wall
 * from below the floor to under its top, so neither end of the wall's lower piece stands free (the floor's end runs out of the crop, the
 * other stops at the window): before, its layers were left out. Now the chain stands under the wall's foot, past the crop's bottom
 * edge, its extension lines running out from each layer's edge: it equals the IFC's layer set (which locates the brick from the plaster
 * face), the overall on the line beyond is the sum, it measures inside the crop, and on the printed sheet no figure stands on a cut face
 * or on another. FZK-Haus has no wall of more than one layer, hence this fixture.
 */

import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import { ALL_CHOICES } from '../annotate/choices.js';
import { annotateSetHeadless, type HeadlessAnnotateResult } from '../annotate/headless.js';
import { generateDefaultSet, type DefaultSet } from '../default-set.js';
import type { ProjectView, SectionProjectView } from '../document.js';
import type { DraftEntity } from '../draft-types.js';
import { annotationsOf, openModel, sheetGraphics, type OpenedModel } from '../headless.js';
import { sectionPlaneThrough } from '../section-plane.js';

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

  it('chains the wall through its layers as the IFC gives them beyond the crop edge, with the overall, no figure on a cut face or on another on the printed sheet', async () => {
    const layers = layerThicknesses(STEP);
    expect(layers).toEqual([0.04, 0.14, 0.12]);
    const view = detailOf(20);
    const { all } = await run(view);
    const dims = all.filter((d): d is DraftEntity & { shape: Dim } => d.viewId === view.id && d.shape.type === 'dimension');
    const of = (kind: string) => dims.filter((d) => stampKey(d).startsWith(`${kind}:`) && stampKey(d).endsWith(`@${WALL}`));
    const chain = spans(of('layers')), overall = spans(of('thickness'));
    console.log(`measure: wall #${WALL} layers ${JSON.stringify(layers)}, chain ${JSON.stringify(chain.map((v) => +v.toFixed(4)))}, overall ${JSON.stringify(overall.map((v) => +v.toFixed(4)))}`);
    expect(chain).toHaveLength(layers.length);
    chain.forEach((v, i) => expect(Math.abs(v - layers[i]), `layer ${i}`).toBeLessThanOrEqual(0.0005));
    expect(overall).toHaveLength(1);
    expect(Math.abs(overall[0] - chain.reduce((a, b) => a + b, 0))).toBeLessThanOrEqual(0.0005);
    expect(Math.abs(overall[0] - 0.3)).toBeLessThanOrEqual(0.0005);
    // The layer chain locates the brick from the plaster face; no second string says it again.
    expect(dims.filter((d) => stampKey(d).startsWith('structure:'))).toEqual([]);

    // What it measures is inside the crop; the chain stands under the wall's foot (y 0), outside the drawing, the overall on the line beyond, past the crop's bottom edge.
    const inside = (p: { x: number; y: number }) => p.x >= crop.min.x - 1e-6 && p.x <= crop.max.x + 1e-6 && p.y >= crop.min.y - 1e-6 && p.y <= crop.max.y + 1e-6;
    for (const d of dims) expect([d.shape.a, d.shape.b].every(inside), `${d.params.dimAll} measures inside the crop`).toBe(true);
    expect(Math.max(...of('layers').map((d) => d.shape.at.y)), 'the layer chain stands under the wall').toBeLessThan(0);
    expect(of('thickness')[0].shape.at.y, 'the overall stands beyond the crop').toBeLessThan(crop.min.y);

    // On the printed sheet (the CLI's own path): every figure of the detail, off every cut face and off every other figure.
    const sheet = { id: 'sd', number: 'D-001', name: 'Wall detail', createdAt: 0, paper: 'A3' as const, orientation: 'portrait' as const, viewports: [{ id: 'vpd', viewId: view.id, x: 148, y: 190, scale: 20, width: 0, height: 0, center: null }] };
    const printed = (await sheetGraphics({ ...set, document: { ...set.document, views: [...set.document.views, section, view], sheets: [sheet] } }, model, { annotations: annotationsOf(all, 'en') }))[0];
    const faces = printed.cut.map((ring) => ({ x0: Math.min(...ring.map((p) => p.x)), y0: Math.min(...ring.map((p) => p.y)), x1: Math.max(...ring.map((p) => p.x)), y1: Math.max(...ring.map((p) => p.y)) }));
    expect(faces.length, 'the sheet prints the cut faces of the wall').toBeGreaterThan(0);
    const figures = printed.texts.filter((t) => t.ref?.kind === 'dimension').map((t) => {
      // The text's box on the paper (mm, y down): a figure is about 0.6 of its height wide per character, standing on its baseline.
      const w = 0.6 * t.size * t.text.length, x0 = t.align === 'left' ? 0 : t.align === 'right' ? -w : -w / 2;
      const rad = ((t.angle ?? 0) * Math.PI) / 180, [c, sn] = [Math.cos(rad), Math.sin(rad)];
      const corners = [[x0, 0], [x0 + w, 0], [x0 + w, -t.size], [x0, -t.size]].map(([u, v]) => ({ x: t.at.x + u * c + v * sn, y: t.at.y - u * sn + v * c }));
      return { text: t.text, x0: Math.min(...corners.map((q) => q.x)), y0: Math.min(...corners.map((q) => q.y)), x1: Math.max(...corners.map((q) => q.x)), y1: Math.max(...corners.map((q) => q.y)) };
    });
    expect(figures.map((f) => f.text)).toEqual(expect.arrayContaining(['0.04', '0.14', '0.12', '0.30']));
    const meet = (a: { x0: number; y0: number; x1: number; y1: number }, b: typeof a) => a.x0 < b.x1 - 0.05 && b.x0 < a.x1 - 0.05 && a.y0 < b.y1 - 0.05 && b.y0 < a.y1 - 0.05;
    for (const f of figures) for (const face of faces) expect(meet(f, face), `the figure "${f.text}" stands on a cut face`).toBe(false);
    for (let i = 0; i < figures.length; i++) for (let j = i + 1; j < figures.length; j++) expect(meet(figures[i], figures[j]), `"${figures[i].text}" and "${figures[j].text}" overlap`).toBe(false);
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

  it('at 1:50 leaves the chain out, as before, where no end of the wall stands free inside the crop', async () => {
    const view = detailOf(50);
    const keys = dimsOf(await run(view), view.id).map(stampKey);
    expect(keys.filter((k) => k.startsWith('layers:') || k.startsWith('thickness:'))).toEqual([]);
  }, 120_000);
});
