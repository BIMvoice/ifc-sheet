/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * What a cut's building materials add to a headless sheet beyond the band fills (#645): each hatch's strokes and the membrane lines,
 * as pens in the paint order of the app's sheet (`viewport-pens.ts`, `membrane-overlays.ts`). The bands themselves, the lines that go
 * and the hatches and membranes to draw come from `materialFaces`, the one function the app calls too. A hatch strokes in drawing
 * metres at the pattern's own size (`HATCH_UNIT_M`), as the app does, then maps to the paper. Solid patterns are not drawn here yet
 * (the band's fill carries the colour). When a DXF is wanted (`hatchPatterns`, `DxfSheetOptions`), each hatched face also goes on its
 * pen whole, with its pattern and the runs that draw it (`SheetPen.patterns`): the DXF writes it as one HATCH of the pattern
 * (`dxf-hatch-pattern.ts`) instead of those runs. A PDF or an SVG reads the runs only, so without the wish no face is clipped or kept.
 *
 * The strokes are laid per cut face, as the model cuts it; the DXF's regions are the faces as the sheet shows them, like ones joined where
 * they meet (`joinedMaterialFaces`, #349): two walls of one material round a corner are one HATCH with the corner's outline, not two that
 * overlap in it. The runs are the same either way, so the PDF does not change.
 *
 * By element (`DxfSheetOptions.byElement`, the `element` of `elementPens`) a hatch pen is the pen of one subject, as a line pen is: it
 * carries its element's class, `IsExternal`, curtain panel and name key, so the DXF writes the hatch on its element's layer, and like
 * hatches join only within one subject: an external and an internal wall of one material are two HATCHes, each on its wall's layer.
 * Before, the hatch pens carried no tags: every hatch was written on HATCH, and joined across the classes. By pen nothing changes.
 */

import type { Point2D } from '@ifc-lite/drawing-2d';
import { clipPolygon, clipPolyline } from './clip.js';
import { joinLikeCuts, joinLikeHatches, likeHatchKeys, type JoinedHatch } from './cut-join-drawing.js';
import { dashOf } from './draft-look.js';
import { patternAxes } from './dxf-hatch-pattern.js';
import type { DxfPenTags } from './dxf-export-options.js';
import type { SheetPen } from './sheet-graphic.js';
import type { Rect } from './sheet-frame.js';
import { findPattern, HATCH_UNIT_M } from './hatch-library.js';
import { hatchSegments, type HatchPattern } from './hatch.js';
import type { FacedPolygon, HatchSource, MaterialFaces } from './material-drawing.js';
import type { PenTable, ViewStyler } from './view-style.js';

/** Strokes drawn for one band at most (the app's cap). */
const MAX_STROKES = 20000;
const INK = '#000000';
/** A membrane line is heavier than a cut line by this factor (`membrane-overlays.ts`). */
const MEMBRANE_HEAVIER = 1.4;

/** A cut's faces as a sheet draws them; made for a DXF, also its hatches as regions: like ones joined where their faces are (`hatchRegions`). */
export type SheetFaces = MaterialFaces & { hatchRegions?: JoinedHatch<MaterialFaces['hatches'][number]>[] };

/** How a viewport's pens are split and tagged by element (`elementPens`): `split` is absent unless the sheet is drawn by element. */
export interface ElementPens { split?: ((who: HatchSource) => string) | undefined; tags: (who: HatchSource | undefined) => Pick<DxfPenTags, 'ifcType' | 'external' | 'curtainPanel' | 'nameKey'> }

/**
 * `made` with its like cut faces joined where they meet (`joinLikeCuts`, by `keyOf`). With `hatchPatterns` (a DXF is wanted) its hatches are
 * joined the same way beside them (`hatchRegions`); without it no union is made for them. `hatches` stay per face: they lay the strokes.
 * With `split` (by element) hatches of two subjects never join: each region is one pen's, on one layer.
 */
export function joinedMaterialFaces(made: MaterialFaces, keyOf: (p: FacedPolygon) => string | null, hatchPatterns = false, split?: ElementPens['split']): SheetFaces {
  const faces = joinLikeCuts(made, keyOf);
  if (!hatchPatterns || made.hatches.length === 0) return faces;
  const keys = likeHatchKeys(made.hatches, made.cutPolygons, keyOf);
  return { ...faces, hatchRegions: joinLikeHatches(made.hatches, (h, i) => (keys[i] === null || !split ? keys[i] : `${keys[i]}${split(h)}`)) };
}

export function materialPens(faces: SheetFaces, styler: ViewStyler, at: (p: Point2D) => Point2D, box: Rect, pens: PenTable, patterns: readonly HatchPattern[], hatchPatterns = false, element?: ElementPens): SheetPen[] {
  const out: SheetPen[] = [];
  // One pen per width and, by element, per subject (`ElementPens.split`).
  const byPen = new Map<string, SheetPen>();
  // One pattern object per name: every face hatched with it keeps it (`SheetPen.patterns`), and a pattern can be hundreds of lines.
  const found = new Map<string, HatchPattern | undefined>();
  // With the wish: where each hatch's strokes are, on which pen.
  const laid = new Map<unknown, { pen: SheetPen; pattern: HatchPattern; from: number; count: number }>();
  for (const h of faces.hatches) {
    // What the view hides has no hatch either.
    if (!styler.face({ entityId: h.entityId, ifcType: h.ifcType, materialId: h.materialId }).visible) continue;
    if (!found.has(h.pattern)) found.set(h.pattern, findPattern(h.pattern, patterns));
    const pattern = found.get(h.pattern);
    if (!pattern || pattern.solid) continue;
    const width = pens.materialHatch[h.pen];
    const key = `${width}${element?.split?.(h) ?? ''}`;
    let pen = byPen.get(key);
    if (!pen) {
      pen = { layer: 'HATCH', stroke: INK, width, fill: null, runs: [], regions: [], ...(element?.split ? element.tags(h) : {}) };
      byPen.set(key, pen);
      out.push(pen);
    }
    const { segments } = hatchSegments(h.loops, pattern, { scale: h.scale * HATCH_UNIT_M, angleDeg: 0, maxSegments: MAX_STROKES });
    const from = pen.runs.length;
    for (const s of segments) {
      const a = at(s.a);
      const b = at(s.b);
      // A dot (a zero-length stroke) is a speck a tenth of a millimetre long.
      for (const run of clipPolyline([a, a.x === b.x && a.y === b.y ? { x: b.x + 0.1, y: b.y } : b], box)) pen.runs.push(run);
    }
    if (hatchPatterns) laid.set(h, { pen, pattern, from, count: pen.runs.length - from });
  }
  // The regions themselves, each with its pattern where the strokes lay it: what a DXF writes as one HATCH instead of the runs of the faces
  // it stands for. A region with no ring of three points or more in the viewport is none: whatever runs it has stay loose lines.
  const regions: readonly JoinedHatch<MaterialFaces['hatches'][number]>[] = hatchPatterns ? faces.hatchRegions ?? faces.hatches : [];
  for (const region of regions) {
    const [first, ...rest] = (region.members ?? [region]).flatMap((m) => laid.get(m) ?? []);
    if (!first) continue;
    const loops = region.loops.map((l) => clipPolygon(l.map(at), box)).filter((l) => l.length >= 3);
    if (loops.length === 0) continue;
    const joined = rest.map(({ from, count }) => ({ from, count }));
    (first.pen.patterns ??= []).push({ pattern: first.pattern, loops, axes: patternAxes(at, region.scale * HATCH_UNIT_M), strokes: { from: first.from, count: first.count }, ...(joined.length > 0 ? { joined } : {}) });
  }
  const lines = faces.membranes.flatMap((s) => (s.type === 'line' ? clipPolyline([at(s.a), at(s.b)], box) : []));
  if (lines.length > 0) out.push({ layer: 'MEMBRANE', stroke: INK, width: pens.pens.cut * MEMBRANE_HEAVIER, fill: null, dash: dashOf('dashed'), runs: lines, regions: [] });
  return out.filter((p) => p.runs.length > 0);
}
