/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The door and window symbols of an elevation or section, made the way the app makes them (`project/view-symbols.ts` there): every door
 * and window the drawing shows whose face the view looks at and that has a joinery type (configured, or mapped by the project) gets its
 * frame, panels and opening marks (and glazing bars, arched head and transom row) over the projected mesh, and every door without one
 * that states its operation gets the opening lines of that operation. A section that cuts a door or window keeps the cut the drawing
 * has; the symbols go over it. The headless sheets (`set-sheets.ts`) and the app both call `elevationOpeningSymbols`.
 */

import type { MeshData } from '@ifc-lite/geometry';
import type { Drawing2D, SectionPlaneConfig } from '@ifc-lite/drawing-2d';
import type { DoorOperation } from './door-operation.js';
import type { DrawnJoinery } from './joinery-schedule.js';
import { statedDoorElevationSymbol, typedElevationSymbol } from './joinery-elevation-placement.js';
import type { OpeningConvention } from './joinery-symbols.js';
import { symbolShapes, type OpeningSymbol } from './opening-symbols.js';
import { measuredWindowSpec } from './elevation-measured-window.js';
import type { DraftShape } from './draft-types.js';
import type { ElevationSymbolOptions } from './pane-paint.js';
import { boxOfShapes, glassPanes, IN_FRONT, isGlassMesh, occluders, visiblePanes } from './pane-regions.js';
import { farthestDepths, visibleSymbolShapes } from './symbol-occlusion.js';
import { flattenShape } from './symbols.js';
import { signedDepth } from '@ifc-lite/drawing-2d';
import { doorsShown } from './elevation-door-visible.js';
import { MeshView } from './mesh-view.js';

/** Door and window classes, by the mesh's IFC type. */
const JOINERY_CLASS = /^IFC(DOOR|WINDOW)(STANDARDCASE)?$/i;

/** The elements a drawing shows at least partly (after hidden-line removal). */
export function visibleEntities(drawing: Pick<Drawing2D, 'lines'> | null | undefined): Set<number> {
  const out = new Set<number>();
  for (const l of drawing?.lines ?? []) if (l.visibility !== 'hidden') out.add(l.entityId);
  return out;
}

/** What an elevation's openings are read with: the configured joinery and stated operation of an element by its express id, and its flips. */
export interface ElevationReads {
  typedOf: (id: number) => DrawnJoinery | null;
  operationOf: (id: number) => DoorOperation | null;
  /** The drawing's own flips of an element (bit 1 the hand, bit 2 the swing side), by express id. */
  flipsOf: (id: number) => number;
}

/**
 * `visible`: the elements the drawing shows (`visibleEntities`); `hidden`: the classes the view hides (`hiddenClassesOf`). `options`
 * (`elevationSymbolOptions`) says whether the opening lines are drawn (#965) and whether the windows' panes are found (#980).
 */
export function elevationOpeningSymbols(
  meshes: readonly MeshData[], plane: SectionPlaneConfig, visible: ReadonlySet<number>, hidden: ReadonlySet<string>, reads: ElevationReads, convention: OpeningConvention = 'handle',
  options: ElevationSymbolOptions = {},
): OpeningSymbol[] {
  if (plane.axis === 'y' || plane.customPlane) return [];
  const placement = { convention, openingLines: options.openingLines !== false };
  const byId = new Map<number, { kind: 'door' | 'window'; world: number[]; l2w?: number[]; glass: MeshData[] }>();
  for (const mesh of meshes) {
    const cls = (mesh.ifcType ?? '').toUpperCase();
    if (!JOINERY_CLASS.test(cls) || !visible.has(mesh.expressId) || (mesh.geometryClass ?? 0) === 2) continue;
    const kind = cls.startsWith('IFCDOOR') ? 'door' : 'window';
    if (hidden.has(kind === 'door' ? 'IFCDOOR' : 'IFCWINDOW')) continue;
    const entry = byId.get(mesh.expressId) ?? { kind, world: [], glass: [] };
    entry.l2w ??= mesh.localToWorld;
    if (options.panes && kind === 'window' && isGlassMesh(mesh)) entry.glass.push(mesh);
    const [ox, oy, oz] = mesh.origin ?? [0, 0, 0];
    const p = mesh.positions ?? [];
    for (let i = 0; i + 2 < p.length; i += 3) entry.world.push(ox + p[i], oy + p[i + 1], oz + p[i + 2]);
    byId.set(mesh.expressId, entry);
  }
  // A door of which only a sliver is seen (through a window, behind a wall) is not on this facade: no symbol.
  const doorWorld = new Map([...byId].filter(([, e]) => e.kind === 'door').map(([id, e]) => [id, e.world] as const));
  // The meshes are asked about twice (what hides a door, then what hides a symbol or a pane): measured in the view once, for this call only.
  const view = new MeshView(plane);
  const onFacade = doorsShown(meshes, plane, doorWorld, (m) => !hidden.has((m.ifcType ?? '').toUpperCase()), view);
  for (const id of doorWorld.keys()) if (!onFacade.has(id)) byId.delete(id);
  const out: OpeningSymbol[] = [];
  /** The panes of a window: its symbol's lights when it has a type, else its translucent glass (`pane-regions.ts`). */
  const found: { index: number; panes: DraftShape[]; depth: number; id: number }[] = [];
  const addPanes = (index: number, id: number, entry: { world: number[] }, panes: DraftShape[]) => {
    if (!options.panes || panes.length === 0) return;
    let depth = Infinity;
    for (let i = 0; i + 2 < entry.world.length; i += 3) depth = Math.min(depth, -signedDepth({ x: entry.world[i], y: entry.world[i + 1], z: entry.world[i + 2] }, plane));
    found.push({ index, panes, depth, id });
  };
  for (const [id, entry] of byId) {
    const drawn = entry.l2w ? reads.typedOf(id) : null;
    const placed = drawn && entry.l2w ? typedElevationSymbol(drawn.spec, entry.world, entry.l2w, plane, drawn.flips, placement) : null;
    if (placed) { out.push({ id, kind: entry.kind, shapes: placed.thin, dashed: placed.dashed }); if (entry.kind === 'window') addPanes(out.length - 1, id, entry, placed.panes); continue; }
    // A window with no type (mesh-only): the plain window of its measured box, so it has its frame (#651); its glass is the model's own.
    const measured = entry.kind === 'window' && !drawn && entry.l2w ? measuredWindowSpec(entry.world, entry.l2w) : null;
    const plain = measured && entry.l2w ? typedElevationSymbol(measured, entry.world, entry.l2w, plane, 0, placement) : null;
    if (plain) { out.push({ id, kind: 'window', shapes: plain.thin, dashed: plain.dashed }); addPanes(out.length - 1, id, entry, glassPanes(entry.glass, plane)); continue; }
    if (entry.kind === 'window' && !drawn && options.panes && entry.glass.length > 0) {
      // A window too small or oddly placed for a symbol still has its glass.
      out.push({ id, kind: 'window', shapes: [] });
      addPanes(out.length - 1, id, entry, glassPanes(entry.glass, plane));
      continue;
    }
    // No configured type: a door's stated operation, turned by the drawing's own flips as its plan symbol is (a configured type wins, above).
    const stated = entry.kind === 'door' && entry.l2w && !drawn ? reads.operationOf(id) : null;
    const own = stated && entry.l2w ? statedDoorElevationSymbol(stated, entry.world, entry.l2w, plane, reads.flipsOf(id), placement) : null;
    if (own) out.push({ id, kind: 'door', shapes: own.thin, dashed: own.dashed });
  }
  // What lies in front of a symbol hides it (a column, a frame, a balcony, a canopy): its lines and panes keep only the part nothing covers.
  const depthOf = new Map<number, number>();
  for (const [id, entry] of byId) {
    let depth = Infinity;
    for (let i = 0; i + 2 < entry.world.length; i += 3) depth = Math.min(depth, -signedDepth({ x: entry.world[i], y: entry.world[i + 1], z: entry.world[i + 2] }, plane));
    depthOf.set(id, depth);
  }
  const boxes = [...out.flatMap((s) => { const b = boxOfShapes(symbolShapes(s).map((x) => ({ type: 'polyline' as const, pts: flattenShape(x).pts, closed: false }))); return b ? [b] : []; }),
    ...found.flatMap((f) => { const b = boxOfShapes(f.panes); return b ? [b] : []; })];
  if (boxes.length === 0) return out;
  const occ = occluders(meshes, plane, boxes, (m) => !hidden.has((m.ifcType ?? '').toUpperCase()), false, view);
  for (const f of found) {
    const panes = visiblePanes(f.panes, f.depth, f.id, occ);
    if (panes.length > 0) out[f.index] = { ...out[f.index], panes };
  }
  const farthest = farthestDepths(occ);
  return out.flatMap((s) => {
    const limit = (depthOf.get(s.id) ?? Infinity) - IN_FRONT;
    const cut = (shapes: DraftShape[] | undefined) => shapes && visibleSymbolShapes(shapes, limit, s.id, occ, farthest);
    const kept: OpeningSymbol = { ...s, shapes: cut(s.shapes)!, ...(s.heavy ? { heavy: cut(s.heavy) } : {}), ...(s.dashed ? { dashed: cut(s.dashed) } : {}) };
    // A symbol whose every line is behind something in front of it is not drawn (a window wholly behind a column).
    return symbolShapes(s).length > 0 && symbolShapes(kept).length === 0 && !kept.panes?.length ? [] : [kept];
  });
}
