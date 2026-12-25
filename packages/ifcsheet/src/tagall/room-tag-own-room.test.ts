/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * On a section a room's name never stands in another room. A name with no clear place in its own room went to the nearest free
 * place on the drawing, which mostly is the room above or beside it: the demo's Section B-B named its kitchens in the living
 * rooms one floor up, FZK's Section A-A its living room in the gallery. The same for a door's tag: the demo's lift doors were
 * tagged one floor down. Read off the drafts the two buildings' sections get.
 */

import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { ALL_CHOICES } from '../annotate/choices.js';
import { annotateSetHeadless } from '../annotate/headless.js';
import { generateDefaultSet } from '../default-set.js';
import type { DraftEntity } from '../draft-types.js';
import { generateViewDrawings, openModel } from '../headless.js';
import { pointInRing, rectHitsRing, ringBounds, type Rect } from '../labels/label-geometry.js';
import { viewElements } from '../labels/view-elements.js';
import { textBoxOf } from '../text-leader.js';
import { wrapWidthEm } from '../text-wrap.js';
import { roomsOfCut } from './cut-rooms.js';
import { MARK_TYPE_ID, ROOM_TYPE_ID } from './types.js';

const VIEWER = new URL('../../../../apps/viewer/', import.meta.url);
const WASM = fileURLToPath(new URL('../../../wasm/pkg/ifc-lite_bg.wasm', import.meta.url));
const MODELS = ['public/samples/bloc-p4.ifc', 'src/test/__fixtures__/AC20-FZK-Haus.ifc'].map((p) => fileURLToPath(new URL(p, VIEWER)));

const textRect = (d: DraftEntity): Rect => {
  if (d.shape.type !== 'text') throw new Error('not a text');
  const pts = textBoxOf(d.shape.p, d.shape.text, d.shape.height, d.shape.rotation, d.shape.frame, 1, wrapWidthEm);
  return { x0: Math.min(...pts.map((p) => p.x)), y0: Math.min(...pts.map((p) => p.y)), x1: Math.max(...pts.map((p) => p.x)), y1: Math.max(...pts.map((p) => p.y)) };
};

for (const path of MODELS) {
  const missing = !existsSync(path) ? `${path} not found` : !existsSync(WASM) ? 'wasm bundle not built: run `pnpm build:wasm:fetch`' : null;
  if (missing) console.warn(`[ifcsheet] skipping the own-room test: ${missing}`);
  describe.skipIf(missing !== null)(`the room names on the sections of ${path.split('/').pop()}`, () => {
    it('stand in no other room, and every room cut keeps its name', async () => {
      const model = await openModel(new Uint8Array(readFileSync(path)));
      const set = generateDefaultSet(model, { now: 0 })!;
      const sections = set.document.views.filter((v) => v.kind === 'section');
      const drawings = await generateViewDrawings(sections, model.buildingMeshes, set.levels, model.extent!);
      const guidOf = (id: number) => model.dataStore.entities.getGlobalId(id) || null;
      const { all } = await annotateSetHeadless({ model, set, choices: { ...ALL_CHOICES, dimall: false, levelall: false } as typeof ALL_CHOICES, viewIds: new Set(sections.map((s) => s.id)) });
      const astray: string[] = [];
      let named = 0, doors = 0;
      for (const s of sections) {
        const drawing = drawings.get(s.id)!;
        const rooms = roomsOfCut(drawing.config.plane, drawing, model.meshes, guidOf);
        const tags = all.filter((d) => d.viewId === s.id && d.params.atype === ROOM_TYPE_ID);
        named += tags.length;
        expect(new Set(tags.map((t) => t.params.labelOf)), `${s.name}: the rooms named`).toEqual(new Set(rooms.map((r) => r.guid)));
        for (const t of tags) {
          for (const r of rooms) {
            if (r.guid !== t.params.labelOf && rectHitsRing(textRect(t), r.ring)) astray.push(`${s.name}: ${t.shape.type === 'text' ? t.shape.text.replace(/\n/g, ' ') : ''}`);
          }
        }
        // A door always has a place in its room: itself. (A window seen in part may not.)
        for (const e of viewElements(drawing)) {
          if (e.cut || !/^ifcdoor/i.test(model.dataStore.entities.getTypeName(e.renderId) ?? '')) continue;
          const b = ringBounds(e.ring), at = { x: (b.x0 + b.x1) / 2, y: (b.y0 + b.y1) / 2 };
          const home = rooms.find((r) => pointInRing(r.ring, at));
          const mark = home && all.find((d) => d.viewId === s.id && d.params.atype === MARK_TYPE_ID && d.params.labelOf === guidOf(e.renderId));
          if (!mark) continue;
          doors++;
          if (rooms.some((r) => r !== home && rectHitsRing(textRect(mark), r.ring))) astray.push(`${s.name}: the tag of a door`);
        }
      }
      expect(doors).toBeGreaterThan(0);
      expect(named).toBeGreaterThan(0);
      expect(astray).toEqual([]);
    }, 120_000);
  });
}
