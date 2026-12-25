/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Door and window tags on elevations and sections (#1028), on AC20-FZK-Haus through `annotateSetHeadless`, what
 * `ifcsheet build --annotate` and the MCP tool run. Before, TAGALL placed marks on plans only: an elevation got its level
 * marks and no tag at all, a section its room tags. Now each elevation and section has one mark for every door and window it
 * shows (it cuts it, or sees its face; one only hidden lines reach is not shown), beside it, inside the view, over no other
 * door or window and over no other tag; a second run adds none.
 */

import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { Drawing2D } from '@ifc-lite/drawing-2d';
import { beforeAll, describe, expect, it } from 'vitest';
import { generateDefaultSet, type DefaultSet } from '../default-set.js';
import type { DraftEntity } from '../draft-types.js';
import { AXIS_NAME, annotationFrameOf } from '../drawing-frame.js';
import { openModel, type OpenedModel } from '../headless.js';
import { textRectOf } from '../labels/label-attach.js';
import { rectRingGap, rectsOverlap, ringBounds, type Rect } from '../labels/label-geometry.js';
import { viewElements, type ViewElement } from '../labels/view-elements.js';
import { storeyFloorsOf } from '../plan-projection.js';
import { MARK_TYPE_ID, ROOM_TYPE_ID } from '../tagall/types.js';
import { generateViewDrawings, terrainMeshesOf } from '../view-drawings.js';
import { ALL_CHOICES } from './choices.js';
import { annotateSetHeadless, type HeadlessAnnotateResult } from './headless.js';

const FZK = fileURLToPath(new URL('../../../../apps/viewer/src/test/__fixtures__/AC20-FZK-Haus.ifc', import.meta.url));
const WASM = fileURLToPath(new URL('../../../wasm/pkg/ifc-lite_bg.wasm', import.meta.url));
const missing = !existsSync(FZK) ? 'AC20-FZK-Haus.ifc not found' : !existsSync(WASM) ? 'wasm bundle not built: run `pnpm build:wasm:fetch`' : null;
if (missing) console.warn(`[ifcsheet] skipping the elevation and section tags test: ${missing}`);

/** A door or window seen beyond the cut shows its face from this width and height, metres (`SEEN_FACE_MIN`); the rule is restated here, not imported. */
const FACE_MIN = 0.2;

describe.skipIf(missing !== null)('door and window tags on the elevations and sections of AC20-FZK-Haus (#1028)', () => {
  let model: OpenedModel;
  let set: DefaultSet;
  let result: HeadlessAnnotateResult;
  let drawings: Map<string, Drawing2D>;

  const classOf = (renderId: number) => model.dataStore!.entities.getTypeName(renderId);
  const guidOf = (renderId: number) => model.dataStore!.entities.getGlobalId(renderId);
  const isOpening = (e: ViewElement) => /^ifc(door|window)/i.test(classOf(e.renderId));
  const sideViews = () => set.document.views.filter((v) => (v.kind === 'elevation' || v.kind === 'section') && drawings.has(v.id));
  /** The doors and windows the drawing shows: cut, or with a face seen (what is seen of it is not a sliver). */
  const shown = (drawing: Drawing2D): ViewElement[] => viewElements(drawing).filter((e) => {
    const b = ringBounds(e.ring);
    return isOpening(e) && (e.cut === true || Math.min(b.x1 - b.x0, b.y1 - b.y0) >= FACE_MIN);
  });
  const marksOf = (viewId: string, drafts: readonly DraftEntity[] = result.all) => drafts.filter((d) => d.viewId === viewId && d.params.atype === MARK_TYPE_ID);
  /** The box of a tag's text and frame, in the frame its view is annotated in. */
  const boxOf = (d: DraftEntity, drawing: Drawing2D): Rect => {
    if (d.shape.type !== 'text') throw new Error('a tag is a text');
    const { up, right } = annotationFrameOf(AXIS_NAME[drawing.config.plane.axis]);
    return textRectOf(d.shape, up, undefined, right);
  };

  beforeAll(async () => {
    model = await openModel(new Uint8Array(readFileSync(FZK)));
    const made = generateDefaultSet(model, { now: 0 });
    if (!made) throw new Error('no set: the model has no extent');
    set = made;
    result = await annotateSetHeadless({ model, set, choices: ALL_CHOICES });
    // The drawings the run annotated, cut the same way.
    drawings = await generateViewDrawings(set.document.views, model.buildingMeshes, set.levels, model.extent!, undefined, undefined, storeyFloorsOf(model.buildingMeshes, model.dataStore?.spatialHierarchy), terrainMeshesOf(model.meshes, model.dataStore), model.dataStore);
  }, 300_000);

  it('gives an elevation and a section one tag for each door and window it shows, and none for one it does not', () => {
    const tagged = { elevation: 0, section: 0 };
    for (const view of sideViews()) {
      const drawing = drawings.get(view.id)!;
      const want = shown(drawing).map((e) => guidOf(e.renderId)).sort();
      const got = marksOf(view.id).map((d) => String(d.params.labelOf)).sort();
      expect(got, `${view.name}: one tag per door and window shown`).toEqual(want);
      // Shown means drawn: the element has a cut face or a line that is not hidden in this drawing.
      const drawn = new Set([...drawing.cutPolygons.map((p) => p.entityId), ...drawing.lines.filter((l) => l.visibility !== 'hidden').map((l) => l.entityId)].map(guidOf));
      expect(got.filter((guid) => !drawn.has(guid)), `${view.name}: every tagged element is drawn`).toEqual([]);
      tagged[view.kind as 'elevation' | 'section'] += got.length;
    }
    expect(tagged.elevation, 'the elevations have door and window tags').toBeGreaterThan(0);
    expect(tagged.section, 'the sections have door and window tags').toBeGreaterThan(0);
  });

  it('does not tag on a facade the doors and windows of the other facades', () => {
    const ds = model.dataStore!;
    const all = new Set(model.buildingMeshes.filter((m) => /^ifc(door|window)/i.test(ds.entities.getTypeName(m.expressId))).map((m) => m.expressId)).size;
    expect(all, 'the house has doors and windows').toBeGreaterThan(0);
    const facades = sideViews().filter((v) => v.kind === 'elevation' && !v.interior);
    expect(facades.length).toBeGreaterThan(0);
    for (const view of facades) expect(marksOf(view.id).length, `${view.name} tags fewer than all ${all} doors and windows of the house`).toBeLessThan(all);
  });

  it('reads the mark the plan gives the same door or window', () => {
    const textOf = (d: DraftEntity) => (d.shape.type === 'text' ? d.shape.text : '');
    const plans = new Set(set.document.views.filter((v) => v.kind === 'plan').map((v) => v.id));
    const onPlan = new Map(result.all.filter((d) => plans.has(d.viewId) && d.params.atype === MARK_TYPE_ID).map((d) => [String(d.params.labelOf), textOf(d)]));
    let compared = 0;
    for (const view of sideViews()) for (const d of marksOf(view.id)) {
      const planText = onPlan.get(String(d.params.labelOf));
      if (planText === undefined) continue;
      compared++;
      expect(textOf(d), `${view.name}: the tag of ${String(d.params.labelOf)}`).toBe(planText);
    }
    expect(compared, 'doors and windows tagged on a plan and on an elevation or section').toBeGreaterThan(0);
  });

  it('places each tag beside its door or window, inside the view, over no door or window and over no other tag', () => {
    for (const view of sideViews()) {
      const drawing = drawings.get(view.id)!;
      const openings = shown(drawing);
      const marks = marksOf(view.id);
      const reach = 1; // A tag stands within a metre of what it tags: its gap and its own size, at the scales of this set.
      const frame: Rect = { x0: drawing.bounds.min.x - reach, y0: drawing.bounds.min.y - reach, x1: drawing.bounds.max.x + reach, y1: drawing.bounds.max.y + reach };
      for (const d of marks) {
        const box = boxOf(d, drawing);
        const name = `${view.name}: the tag "${d.shape.type === 'text' ? d.shape.text : ''}"`;
        const own = openings.find((e) => guidOf(e.renderId) === d.params.labelOf)!;
        const gap = rectRingGap(box, own.ring);
        // Beside it, or wholly inside it where its room has no clear place beside it; never across its edge.
        const door = ringBounds(own.ring);
        const inside = box.x0 >= door.x0 && box.y0 >= door.y0 && box.x1 <= door.x1 && box.y1 <= door.y1;
        expect(inside || gap > 0, `${name} stands off its element, or inside it`).toBe(true);
        expect(gap, `${name} stands beside its element`).toBeLessThan(reach);
        expect(box.x0 >= frame.x0 && box.y0 >= frame.y0 && box.x1 <= frame.x1 && box.y1 <= frame.y1, `${name} is inside the view`).toBe(true);
        expect(openings.filter((e) => e !== own && rectsOverlap(box, ringBounds(e.ring))).map((e) => classOf(e.renderId)), `${name} lies over no other door or window`).toEqual([]);
      }
      // The tags of the view: the marks and the room tags a section has.
      const tags = result.all.filter((d) => d.viewId === view.id && d.shape.type === 'text' && (d.params.atype === MARK_TYPE_ID || d.params.atype === ROOM_TYPE_ID)).map((d) => ({ d, box: boxOf(d, drawing) }));
      const over: string[] = [];
      for (let i = 0; i < tags.length; i++) for (let j = i + 1; j < tags.length; j++) {
        if (tags[i]!.d.params.atype === ROOM_TYPE_ID && tags[j]!.d.params.atype === ROOM_TYPE_ID) continue;
        if (rectsOverlap(tags[i]!.box, tags[j]!.box)) over.push(`${String(tags[i]!.d.params.labelOf)} / ${String(tags[j]!.d.params.labelOf)}`);
      }
      expect(over, `${view.name}: no tag over another`).toEqual([]);
    }
  });

  it("a second run, given the first run's drafts, adds no tag", async () => {
    const again = await annotateSetHeadless({ model, set, choices: ALL_CHOICES, existing: result.all });
    for (const view of sideViews()) expect(marksOf(view.id, again.all).length, view.name).toBe(marksOf(view.id).length);
    expect(again.summary.views.filter((v) => v.kind !== 'plan').flatMap((v) => v.results).filter((r) => r.command === 'tagall').every((r) => r.added === 0)).toBe(true);
  }, 300_000);
});
