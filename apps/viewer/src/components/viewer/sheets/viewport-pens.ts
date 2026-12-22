/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * A viewport's drawing as paper pens. Every face and line takes its style from the view's one styler (`project/view-styler.ts`,
 * the engine's `viewStyler`, #34) and is grouped by pen with the engine's `penGroups`: the drafting view draws the same item with
 * the same colour, weight, dash and fill, and so do the headless sheets of the command line. Cut fills keep their colour, and
 * category and material cut hatches are laid out in drawing units. Paths are grouped by pen, so a sheet stays a handful of SVG paths.
 *
 * A linked model's style (`project/model-styles.ts`, #96) is the styler's last word: a halftone element's stroke and fill go
 * lighter, keeping their weights; its hatch does here.
 */

import type { Drawing2D } from '@ifc-lite/drawing-2d';
import { drawingToScreen, type SectionAxisName, type ViewTransform } from '@/drafting/frame';
import { HATCH_UNIT_M } from '@/drafting/annotation';
import { findPattern } from '@/drafting/hatch/library';
import { hatchSegments } from '@/drafting/hatch/fill';
import type { HatchPattern } from '@/drafting/hatch/pattern';
import { cutHatches, type StyledDrawing } from '@/project/view-graphics';
import { fillOrder } from '@/project/view-scheme-style';
import { DEFAULT_GRAPHIC_STANDARD, type GraphicStandard } from '@/drafting/graphic-standard';
import type { ResolvedViewGraphics } from '@/project/types';
import { halftoneColor, type EntityStyleOf } from '@/project/model-styles';
import { appViewStyler, materialOf } from '@/project/view-styler';
import { joinLikeHatches, penGroups, penOrder, type ViewStyler } from '@bimvoice/ifcsheet';
import { splitsByName } from '@bimvoice/ifcsheet/dxf';

export interface Pen {
  d: string;
  stroke: string | null;
  /** Paper millimetres. */
  width: number;
  fill: string | null;
  dash?: string;
  /** The DXF layer it exports on. */
  layer: string;
  /** A colour scheme's fill (#92): the DXF carries it as a solid hatch, which a plain cut-face fill is not. */
  solid?: boolean;
  /**
   * A coloured surface (#499): a visible face in its material's colour, under every line. Painted in the order given (far to near), filled
   * non-zero with a hairline of its own colour closing the seams between triangles; the DXF keeps lines only and leaves it out.
   */
  surface?: true;
  /**
   * A colour scheme's hatch over its rooms (#493): `d` holds the pattern's strokes, which the DXF leaves out; it writes the rooms
   * (`outline`, their loops) as a HATCH of the pattern `name` instead, the pattern drawn `unit` paper millimetres per pattern millimetre.
   */
  schemeHatch?: { name: string; outline: string; unit: number };
  /**
   * A cut face's pattern hatch (its material's, its category's or its own): `d` holds the pattern's strokes, which the DXF leaves out; it
   * writes each face as a HATCH of the pattern `name` instead, as the engine's sheets do (`SheetPen.patterns`). One entry per pattern and
   * size: `outline` is the faces' loops one after the other, `regions` how many loops each face has, and `axes` where the pattern's frame
   * is on the paper (its origin, then the ends of one pattern unit along x and along y: six numbers, paper millimetres). A face is one as
   * the sheet shows it: material hatches of like cut faces that meet (two walls round a corner, #349) are one region, as in the engine's.
   */
  patterns?: { name: string; axes: string; outline: string; regions: number[] }[];
  /** With a CAD layer standard: the element class and material the pen is split by (`dxf-tags.ts`). */
  ifcType?: string;
  material?: string;
  external?: boolean;
  curtainPanel?: boolean;
  /** What an element of a class that does not say what it is (a proxy) is called: its layer's part (`elementLayerKey`, the engine's rule). */
  nameKey?: string;
}

/** One pattern and size of a hatch pen: the faces the DXF writes as HATCHes of it (`Pen.patterns`). */
type PenPattern = NonNullable<Pen['patterns']>[number];

/** The CAD layer standard's view of a drawing: pens are split per element class and material only when it is given. */
export interface CadPenContext {
  /** The IfcMaterial name of an element (or of one of its layers when `materialId` is given), or null. */
  materialOf(entityId: number, materialId?: number): string | null;
  /** Whether the element is external (`IsExternal`, #831): the element layer standard splits walls by it. */
  externalOf?(entityId: number): boolean | undefined;
  /** Whether the element is a curtain wall panel (`curtainPanelIdsOf`): only those plates go on A-GLAZ-CURT. */
  curtainPanelOf?(entityId: number): boolean;
  /** What an element is called, as its layer's part (`elementLayerKeyReader`): asked only for the classes split by name. */
  layerKeyOf?(entityId: number): string | undefined;
}

/** The hairline a coloured surface is stroked with, in its own colour, paper millimetres: it closes the seams between its triangles. */
const SURFACE_SEAM = 0.1;

type Ring = readonly { x: number; y: number }[];

/** Twice a ring's signed area; positive is counter-clockwise in the drawing coordinates it is given in. */
const signedArea = (ring: Ring): number => {
  let sum = 0;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % ring.length];
    sum += a.x * b.y - b.x * a.y;
  }
  return sum / 2;
};

/**
 * A fill's rings (its outer ring first, then its holes) wound for a non-zero fill: every outer ring the same way and every hole
 * the other way. A pen gathers every face of its colour into one path, and the non-zero fill of them is their union — two
 * overlapping faces add up instead of cancelling as even-odd does — while a hole still cancels its own outer ring. A degenerate
 * ring (zero area) cannot be wound and fills nothing either way.
 */
const wound = (rings: readonly Ring[]): Ring[] =>
  rings.map((ring, i) => ((signedArea(ring) >= 0) === (i === 0) ? ring : [...ring].reverse()));

/** Default pens, paper millimetres (the default graphic standard's; the overlays that do not take a standard yet draw with these). */
export const PEN = DEFAULT_GRAPHIC_STANDARD.pens;

export function viewportPens(
  drawing: Drawing2D | StyledDrawing, graphics: ResolvedViewGraphics | undefined, t: ViewTransform, axis: SectionAxisName, extraPatterns: readonly HatchPattern[], cad?: CadPenContext,
  /** Each entity's model style; absent: every model draws normally. */
  styleOf?: EntityStyleOf,
  standard: GraphicStandard = DEFAULT_GRAPHIC_STANDARD,
  /** The view's styler; default: the app's for these inputs (`appViewStyler`), the one the drafting view draws with. */
  styler: ViewStyler = appViewStyler(graphics, drawing, standard, styleOf),
  /** Drawing metres one pattern millimetre of a colour scheme's hatch is (the scale the view is printed at, over 1000); default: 1:100. A pattern is drawn at its printed size whatever the scale. */
  schemeUnit: number = HATCH_UNIT_M,
): Pen[] {
  const base = standard.pens;
  const pt = (p: { x: number; y: number }) => {
    const s = drawingToScreen(p, t, axis);
    return `${s.x.toFixed(2)} ${s.y.toFixed(2)}`;
  };
  const loop = (pts: readonly { x: number; y: number }[]) => `M${pts.map(pt).join('L')}Z`;
  // Under a CAD layer standard a pen also carries the class and material of what it draws, and is split by them.
  const subject = (ifcType: string | undefined, entityId: number | undefined, materialId?: number): { key: string; tags: Pick<Pen, 'ifcType' | 'material' | 'external' | 'curtainPanel' | 'nameKey'> } => {
    if (!cad) return { key: '', tags: {} };
    const material = entityId === undefined ? null : cad.materialOf(entityId, materialId);
    const external = entityId === undefined ? undefined : cad.externalOf?.(entityId);
    const curtainPanel = entityId !== undefined && !!cad.curtainPanelOf?.(entityId);
    // A proxy, or another class that does not say what the thing is, is split by what it is called, as the engine's sheets split it (`elementPens`).
    const nameKey = entityId !== undefined && splitsByName(ifcType) && !curtainPanel ? cad.layerKeyOf?.(entityId) : undefined;
    return { key: `|${ifcType ?? ''}|${material ?? ''}|${external ?? ''}|${curtainPanel ? 'panel' : ''}|${nameKey ?? ''}`, tags: { ...(ifcType ? { ifcType } : {}), ...(material ? { material } : {}), ...(external !== undefined ? { external } : {}), ...(curtainPanel ? { curtainPanel } : {}), ...(nameKey ? { nameKey } : {}) } };
  };
  const out: Pen[] = [];
  // The coloured surfaces come first, in their own order: pens grouped by colour would paint a far face over a near one.
  if ('surfaceFills' in drawing && drawing.surfaceFills) {
    for (const f of drawing.surfaceFills) {
      if (!styler.face(f).visible) continue;
      const last = out[out.length - 1];
      const d = wound([f.polygon.outer]).map(loop).join('');
      if (last?.surface && last.fill === f.surfaceColour) last.d += d;
      else out.push({ d, stroke: f.surfaceColour, width: SURFACE_SEAM, fill: f.surfaceColour, layer: 'SURFACE', surface: true });
    }
  }
  for (const g of penGroups(fillOrder(drawing), drawing.lines, styler, cad ? (l) => subject(l.ifcType, l.entityId).key : undefined)) {
    if (g.fill !== null) {
      // A scheme's colour and the cut faces' poché go into the DXF as solid hatches, the poché on its element's layer when the DXF is by element.
      const face = g.faces[0];
      out.push({ d: g.faces.map((p) => wound([p.polygon.outer, ...p.polygon.holes]).map(loop).join('')).join(''), stroke: null, width: 0, fill: g.fill, layer: g.layer, ...(g.layer === 'COLOUR' || g.layer === 'FILL' ? { solid: true } : {}), ...(g.layer === 'FILL' && face ? subject(face.ifcType, face.entityId).tags : {}) });
      continue;
    }
    const first = g.lines[0];
    out.push({
      d: g.lines.map((l) => `M${pt(l.line.start)}L${pt(l.line.end)}`).join(''), stroke: g.stroke, width: g.width, fill: null,
      layer: g.layer, ...(g.dash ? { dash: g.dash } : {}), ...(first ? subject(first.ifcType, first.entityId).tags : {}),
    });
  }
  const ink = (colour: string, entityId: number | undefined) => (entityId !== undefined && styleOf?.(entityId) === 'halftone' ? halftoneColor(colour) : colour);
  const hatches = new Map<string, Pen>();
  // The faces each pattern entry of a pen hatches, and what a material's hatch joins its neighbours by (`CutHatch.join`; null: never).
  const hatched = new Map<PenPattern, { loops: { x: number; y: number }[][]; join: string | null }[]>();
  const add = (key: string, pen: Omit<Pen, 'd'>, d: string) => {
    const known = hatches.get(key);
    if (known) known.d += d;
    else hatches.set(key, { ...pen, d });
  };
  for (const h of cutHatches(drawing, graphics, standard.materialHatch, materialOf)) {
    const pattern = findPattern(h.pattern, extraPatterns);
    if (!pattern) continue;
    if (h.scheme) {
      // A scheme's hatch is a pen of its own per pattern, so the DXF can write the rooms as one HATCH and skip the strokes.
      if (pattern.solid) continue;
      const segments = hatchSegments(h.loops, pattern, { scale: schemeUnit, angleDeg: 0, maxSegments: 20000 }).segments;
      const known = hatches.get(`scheme:${pattern.name}`);
      const d = segments.map((seg) => `M${pt(seg.a)}L${pt(seg.b)}`).join('');
      const outline = h.loops.map(loop).join('');
      if (known?.schemeHatch) { known.d += d; known.schemeHatch.outline += outline; }
      else hatches.set(`scheme:${pattern.name}`, { d, stroke: h.color, width: h.width ?? base.hatch, fill: null, layer: 'HATCH', schemeHatch: { name: pattern.name, outline, unit: schemeUnit * t.scale } });
      continue;
    }
    const color = ink(h.color, h.source?.entityId);
    if (pattern.solid) {
      add(`solid:${color}`, { stroke: null, width: 0, fill: color, layer: 'HATCH' }, wound(h.loops).map(loop).join(''));
      continue;
    }
    // A face with no ring of three points or more is no region: it has nothing to hatch, on the sheet or in the DXF.
    const rings = h.loops.filter((l) => l.length >= 3);
    if (rings.length === 0) continue;
    const segments = hatchSegments(h.loops, pattern, { scale: h.scale * HATCH_UNIT_M, angleDeg: 0, maxSegments: 20000 }).segments;
    const width = h.width ?? base.hatch;
    const who = subject(h.source?.ifcType, h.source?.entityId, h.source?.materialId);
    const key = `hatch:${color}:${width}${who.key}`;
    add(key, { stroke: color, width, fill: null, layer: 'HATCH', ...who.tags }, segments.map((s) => `M${pt(s.a)}L${pt(s.b)}`).join(''));
    // The face itself with its pattern, for the DXF: the pattern is laid from the drawing's origin, a unit of it `h.scale * HATCH_UNIT_M` metres.
    const pen = hatches.get(key);
    const unit = h.scale * HATCH_UNIT_M;
    const axes = [{ x: 0, y: 0 }, { x: unit, y: 0 }, { x: 0, y: unit }].map((p) => drawingToScreen(p, t, axis)).map((p) => `${p.x} ${p.y}`).join(' ');
    if (!pen) continue;
    const entry: PenPattern = pen.patterns?.find((x) => x.name === pattern.name && x.axes === axes) ?? { name: pattern.name, axes, outline: '', regions: [] };
    if (!hatched.has(entry)) (pen.patterns ??= []).push(entry);
    const faces = hatched.get(entry) ?? [];
    faces.push({ loops: rings, join: h.join ?? null });
    hatched.set(entry, faces);
  }
  // Each entry's regions: its faces, like ones joined where they meet as the cut faces under them are (`joinLikeHatches`, the engine's one function).
  for (const [entry, faces] of hatched) {
    for (const region of joinLikeHatches(faces, (f) => f.join)) {
      entry.outline += region.loops.map(loop).join('');
      entry.regions.push(region.loops.length);
    }
  }
  // Fills first, then hatches, then lines (hidden, seen, cut).
  return [...out, ...hatches.values()].sort((a, b) => penOrder(a, base.cut) - penOrder(b, base.cut));
}
