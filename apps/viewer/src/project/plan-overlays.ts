/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * What a floor plan draws over its cut besides drafted entities, grouped by
 * pen — layer, paper weight, line type — so a sheet viewport and the DXF
 * export put each on its own pen: the door and window symbols (thin lines,
 * a configured type's cut parts heavy, its exterior-seen parts dashed) and
 * the roof systems (ridges heavy; hips, eaves and verges seen; valleys
 * dashed; a downslope arrow with the pitch on every plane) and the road
 * corridors (`civil/civil-plan.ts`). Honours the view's hidden categories.
 */

import type { MeshData } from '@ifc-lite/geometry';
import type { SectionPlaneConfig } from '@ifc-lite/drawing-2d';
import type { DraftShape, Pt } from '@/drafting/types';
import { PEN } from '@/components/viewer/sheets/viewport-pens';
import type { GraphicStandard } from '@/drafting/graphic-standard';
import { elevationSymbolOptions, OPENING_CLASS, openingPens, shapesOffLines, type CoverLine, type DetailLevel, type ProjectLevel, type ViewGraphics } from '@bimvoice/ifcsheet';
import type { ProjectView } from './types';
import { planRoofs } from './roof-plan';
import { viewElevationSymbols, viewOpeningSymbols, visibleEntities } from './view-symbols';
import { renderIdGlobalId } from './element-guid';
import type { Drawing2D } from '@ifc-lite/drawing-2d';
import { corridorOverlays } from '@/civil/civil-plan';
import type { LineType } from '@/drafting/styles';
import { gridOverlays } from './grid-overlay';
import { planSymbolsOn } from '@bimvoice/ifcsheet/plan-symbols';
import type { HatchPattern } from '@/drafting/hatch/pattern';
import { paneOverlays } from './pane-overlays';

export interface PlanOverlay {
  /** The DXF layer. */
  layer: string;
  /** Paper millimetres. */
  width: number;
  dashed?: boolean;
  /** A line type of its own (the grid's dash-dot); wins over `dashed`. */
  lineType?: LineType;
  /** The IFC class of what it draws, for the CAD layer standard: a door's symbol `IfcDoor`, a window's `IfcWindow` (#831). */
  ifcType?: string;
  shapes: DraftShape[];
  /** A door's or window's symbol pen: the symbol each shape draws, as its DXF block's name (`OpeningPen.owners`, DXF audit item 7). */
  owners?: string[];
  /** A solid fill of the shapes (each a closed loop), in this colour: a window's panes (#980). Drawn under the linework. */
  fill?: string;
  /** A door or window symbol's cut parts, in the cut pen: they give way to a cut line only (`symbolsOffLines`). */
  heavy?: true;
  /** Labels, drawing coordinates, drawn in a small paper size: level, or turned `angle` degrees clockwise on the screen (a contour's height). */
  texts?: { at: Pt; text: string; angle?: number }[];
}

type Pens = GraphicStandard['pens'];

const roofPen = (pens: Pens, kind: string): { width: number; dashed?: boolean } => {
  switch (kind) {
    case 'ridge': return { width: pens.cut };
    case 'valley': return { width: pens.seen, dashed: true };
    default: return { width: pens.seen };
  }
};

/** The roofs of a plan as overlays (none when the view hides roofs). */
export function roofOverlays(view: ProjectView, plane: SectionPlaneConfig, hidden: ReadonlySet<string>, pens: Pens = PEN): PlanOverlay[] {
  if (view.kind !== 'plan' || hidden.has('IFCROOF')) return [];
  const byPen = new Map<string, PlanOverlay>();
  const pen = (key: string, width: number, dashed?: boolean) => {
    let o = byPen.get(key);
    if (!o) byPen.set(key, (o = { layer: 'ROOF', width, dashed, shapes: [], texts: [] }));
    return o;
  };
  for (const roof of planRoofs(view, plane)) {
    for (const l of roof.lines) {
      const p = roofPen(pens, l.kind);
      pen(`${p.width}:${p.dashed ? 1 : 0}`, p.width, p.dashed).shapes.push({ type: 'line', a: l.a, b: l.b });
    }
    const arrows = pen('arrows', pens.hatch);
    for (const a of roof.arrows) {
      const dx = a.to.x - a.from.x, dy = a.to.y - a.from.y;
      const len = Math.hypot(dx, dy) || 1;
      const ux = dx / len, uy = dy / len, head = Math.min(0.25, len / 3);
      arrows.shapes.push(
        { type: 'line', a: a.from, b: a.to },
        { type: 'line', a: a.to, b: { x: a.to.x - head * (ux * 0.92 - uy * 0.38), y: a.to.y - head * (uy * 0.92 + ux * 0.38) } },
        { type: 'line', a: a.to, b: { x: a.to.x - head * (ux * 0.92 + uy * 0.38), y: a.to.y - head * (uy * 0.92 - ux * 0.38) } },
      );
      arrows.texts!.push({ at: { x: (a.from.x + a.to.x) / 2 - uy * 0.3, y: (a.from.y + a.to.y) / 2 + ux * 0.3 }, text: `${a.pitch}°` });
    }
  }
  return [...byPen.values()].filter((o) => o.shapes.length);
}

/**
 * The door and window symbols of a plan (or, given its drawing, an elevation / section) as overlays, by kind and weight (`openingPens`):
 * each pen carries its kind's class, so a DXF by element puts a door's symbol on A-DOOR-SYMB and a window's on A-GLAZ-SYMB (#831).
 */
export function symbolOverlays(
  meshes: readonly MeshData[], plane: SectionPlaneConfig, flips: Record<string, number> | undefined, hidden: ReadonlySet<string>, drawing?: Drawing2D | null, pens: Pens = PEN, detail: DetailLevel = 'fine', level?: Pick<ProjectLevel, 'storeyGlobalIds'>, planSymbols = true,
  /** The view's graphics: an elevation or section paints its windows' panes (#980) and may leave out the opening lines (#965) as they say. */
  graphics?: ViewGraphics, patterns: readonly HatchPattern[] = [],
): PlanOverlay[] {
  const made = plane.axis === 'y' ? viewOpeningSymbols(meshes, plane, flips, hidden, detail, level, planSymbols) : viewElevationSymbols(meshes, plane, visibleEntities(drawing), hidden, flips, detail, elevationSymbolOptions(graphics));
  // Each with its GlobalId, which names its DXF block as the engine names it, and keeps the name across a model update.
  const symbols = made.map((s) => { const globalId = renderIdGlobalId(s.id); return globalId ? { ...s, globalId } : s; });
  return [...(plane.axis === 'y' ? [] : paneOverlays(symbols, graphics, patterns, pens.hatch)), ...openingPens(symbols, true).map((pen) => ({
    layer: 'SYMBOLS', width: pen.weight === 'heavy' ? pens.cut : pens.hatch, ...(pen.dashed ? { dashed: true } : {}), shapes: pen.shapes, owners: pen.owners,
    ...(pen.kind ? { ifcType: OPENING_CLASS[pen.kind] } : {}), ...(pen.weight === 'heavy' ? { heavy: true as const } : {}),
  }))];
}

/** The solid lines of the overlays' door and window symbols: what a hidden line under them gives way to (`withoutHiddenOnShapes`). */
export const solidSymbolShapes = (overlays: readonly PlanOverlay[]): DraftShape[] =>
  overlays.filter((o) => o.layer === 'SYMBOLS' && !o.dashed && o.fill === undefined).flatMap((o) => o.shapes);

/**
 * The overlays with the door and window symbols' solid lines given way to the view's cut and seen lines (`coverLinesOf`), as the
 * engine's sheets draw them (`openingSheetPens`): a jamb on the wall's cut line is drawn once, in the wall's pen.
 */
export function symbolsOffLines(overlays: readonly PlanOverlay[], cover: readonly CoverLine[]): PlanOverlay[] {
  const solid = overlays.filter((o) => o.layer === 'SYMBOLS' && !o.dashed && o.fill === undefined);
  if (!solid.length || !cover.length) return [...overlays];
  const off = shapesOffLines(solid.map((o) => (o.heavy ? { heavy: o.shapes, thin: [] } : { heavy: [], thin: o.shapes })), cover);
  const trimmed = new Map(solid.map((o, i) => [o, { ...o, shapes: o.heavy ? off[i].heavy : off[i].thin }]));
  return overlays.map((o) => trimmed.get(o) ?? o);
}

/** Everything a plan view overlays: its symbols, roofs and grid; an elevation or section, its door and window symbols and the grid axes it cuts. */
export function planOverlays(
  view: ProjectView, plane: SectionPlaneConfig, meshes: readonly MeshData[] | undefined, flips: Record<string, number> | undefined, hidden: ReadonlySet<string>,
  drawing?: Drawing2D | null,
  /** The scale denominator the overlays are shown at (a sheet viewport's); absent, the view's own. */
  scale?: number,
  pens: Pens = PEN,
  /** The view's detail level (#444): coarse and medium draw the openings simplified. */
  detail: DetailLevel = 'fine',
  /** The view's resolved graphics and the hatch patterns the project has: the panes of an elevation's windows are painted from them (#980). */
  graphics?: ViewGraphics, patterns: readonly HatchPattern[] = [],
): PlanOverlay[] {
  if (view.kind === 'elevation' || view.kind === 'section') return [...(meshes && drawing ? symbolOverlays(meshes, plane, flips, hidden, drawing, pens, detail, undefined, true, graphics, patterns) : []), ...gridOverlays(view, plane, drawing, scale)];
  if (view.kind !== 'plan') return [];
  return [...(meshes ? symbolOverlays(meshes, plane, flips, hidden, undefined, pens, detail, view.level, planSymbolsOn(view.graphics)) : []), ...roofOverlays(view, plane, hidden, pens), ...corridorOverlays(view, plane, hidden), ...gridOverlays(view, plane, drawing, scale)];
}
