/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Drafting entities: the 2D geometry a user draws on a view (phase 4). The engine's, so the project reader of the command line
 * (`draft-read.ts`) and the app read the same shapes, and `ifcsheet build` prints the dimensions the app drew (#479).
 *
 * Coordinates are the view's DRAWING coordinates in metres — the same
 * (x, y) space `@ifc-lite/drawing-2d` emits its lines in — so drafting
 * snaps to the generated drawing directly, and `frame.ts` lifts any point
 * to its true 3D position on the view's plane. There is one entity kind
 * (no detail-line / model-line split); `params` carries custom parameters
 * for later uses (extrusion depth, IFC class, joint type…).
 *
 * Angles are radians, counter-clockwise in drawing space (x right, y up).
 * An arc runs counter-clockwise from `start` to `end`.
 */

/** The outlines a text may have, as drawing practice has it; none is the absence of the field. A circle and a hexagon are the door and the window tag of many offices (#924). */
export const TEXT_FRAMES = ['box', 'rounded', 'bubble', 'circle', 'hexagon'] as const;
/** The outline around a text, as drawing practice has it; none is the absence of the field. */
export type TextFrame = (typeof TEXT_FRAMES)[number];

/** The frames a stored value may name, else none. */
export const asTextFrame = (v: unknown): TextFrame | undefined => (TEXT_FRAMES as readonly unknown[]).includes(v) ? (v as TextFrame) : undefined;

/** How a text's lines are aligned, and which point of its block its insertion point is (#977); left is the absence of the field. */
export const TEXT_ALIGNS = ['left', 'center', 'right'] as const;
export type TextAlign = (typeof TEXT_ALIGNS)[number];

/** The alignment a stored value may name, else none. */
export const asTextAlign = (v: unknown): TextAlign | undefined => ((TEXT_ALIGNS as readonly unknown[]).includes(v) ? (v as TextAlign) : undefined);

/** The ends a leader may carry at its tip (#842); the arrow is the absence of the field. */
export const LEADER_ENDS = ['arrow', 'dot', 'none'] as const;
/** The end a leader carries at its tip: an arrow (the default), a dot, or nothing. */
export type LeaderEnd = (typeof LEADER_ENDS)[number];

/** A leader end a stored value may name, else undefined. */
export const asLeaderEnd = (v: unknown): LeaderEnd | undefined => ((LEADER_ENDS as readonly unknown[]).includes(v) ? (v as LeaderEnd) : undefined);

export interface Pt {
  x: number;
  y: number;
}

export type DraftShape =
  | { type: 'line'; a: Pt; b: Pt }
  | { type: 'polyline'; pts: Pt[]; closed: boolean }
  | { type: 'circle'; c: Pt; r: number }
  | { type: 'arc'; c: Pt; r: number; start: number; end: number };

/**
 * Annotation shapes (phase 4d): drawn on a view like geometry, but read as
 * notation. Text heights are model metres (2.5 mm on paper at 1:100 is
 * 0.25). A dimension measures between its points; `at` places its line.
 * A text with a `width` (model metres, like its height) wraps its words in it (#978). One with a `mask` has paper inside its frame
 * (behind its lines without one), which hides the lines behind it: a tag with no place clear of them. A dimension's `mask` is the same
 * behind its figure.
 */
export type AnnotationShape =
  | { type: 'text'; p: Pt; text: string; height: number; rotation: number; frame?: TextFrame; leader?: Pt; leaderEnd?: Exclude<LeaderEnd, 'arrow'>; align?: Exclude<TextAlign, 'left'>; width?: number; mask?: true }
  | { type: 'leader'; pts: Pt[]; text: string; height: number; leaderEnd?: Exclude<LeaderEnd, 'arrow'> }
  | { type: 'dimension'; variant: 'aligned' | 'linear'; a: Pt; b: Pt; at: Pt; height: number; text?: string; textAt?: Pt; upright?: true; mask?: true }
  | { type: 'radial'; c: Pt; r: number; at: Pt; diameter: boolean; height: number }
  | { type: 'angular'; c: Pt; a: Pt; b: Pt; at: Pt; height: number }
  | LevelMarkShape
  | AxisShape
  | SymbolInstanceShape
  | HatchShape;

/**
 * A hatch. A solid one is see-through (0.85 opacity) unless `opaque` is set (#681): then it is a masking fill, fully opaque in
 * `fill` (absent: white), which hides whatever is drawn before it in the draw order, on screen, the sheet, the PDF and the DXF.
 */
export interface HatchShape {
  type: 'hatch';
  loops: Pt[][];
  pattern: string;
  scale: number;
  angle: number;
  color?: string;
  opaque?: true;
  fill?: string;
}

/**
 * A level mark. `showName` is saved: the mark prints the name of the storey at its height beside the figure (#979), as every mark the tool
 * places does and a hand mark snapped to a storey height; a mark without it prints the figure alone, as it did when it was saved, unless its
 * view switches names on (`ProjectViewBase.levelNames`). `storeyName` is never saved: the name read from the model at print, so a renamed
 * storey follows on reload (`level-names.ts`). `parapet` is saved: the height (as `value`) at which the mark stands for the top of the
 * parapet, which it says beside its figure as long as it reads that height; dragged to another, it prints the figure alone.
 */
export interface LevelMarkShape {
  type: 'level';
  p: Pt;
  value: number;
  height: number;
  ref?: LevelRef;
  showName?: true;
  storeyName?: string;
  parapet?: number;
}

/**
 * What a level mark measures. `at` is the measured point in drawing
 * coordinates. `storey` is set on a plan (the level the plan reads, a storey
 * GlobalId or the level's name): the number then comes from the storey and the
 * symbol may sit anywhere. Without it (a section or elevation) the number is the
 * height of `at` and the symbol stays at that height.
 */
export interface LevelRef {
  at: Pt;
  storey?: string;
}

/**
 * An instance of a symbol (`symbols.ts`): placed at `p`, `scale` drawing
 * units per symbol unit, turned `rotation` radians counter-clockwise as seen
 * on screen. It refers to the definition by id and draws whatever that holds.
 */
export interface SymbolInstanceShape {
  type: 'symbol';
  symbolId: string;
  p: Pt;
  scale: number;
  rotation: number;
  /** A north arrow that turns to the model's true north wherever it is drawn (the site plan's own); without it, an arrow keeps `rotation`. */
  followsNorth?: true;
}

/** Which ends of an axis carry a bubble. */
export type AxisEnds = 'both' | 'start' | 'end' | 'none';

/**
 * A grid axis line from `a` to `b`, dash-dot by default, with its label in a
 * bubble (circle or square) past the chosen ends. `size` is the bubble's
 * smallest diameter / side (model metres); a longer label widens it so the
 * bubble always holds its text.
 */
export interface AxisShape {
  type: 'axis';
  a: Pt;
  b: Pt;
  label: string;
  bubble: 'circle' | 'square';
  ends: AxisEnds;
  size: number;
  height: number;
  lineType: 'continuous' | 'dashed' | 'dotted' | 'dashdot';
}

/** Anything an entity can be: geometry or an annotation. */
export type EntityShape = DraftShape | AnnotationShape;

export function isGeometry(shape: EntityShape): shape is DraftShape {
  return shape.type === 'line' || shape.type === 'polyline' || shape.type === 'circle' || shape.type === 'arc';
}

export type DraftParamValue = string | number | boolean;

export interface DraftEntity {
  id: string;
  /** The project view the entity is drawn on. */
  viewId: string;
  layerId: string;
  shape: EntityShape;
  /** Custom parameters (free-form key → value). */
  params: Record<string, DraftParamValue>;
}

export interface DraftLayer {
  id: string;
  name: string;
  /** CSS colour. */
  color: string;
  visible: boolean;
  locked: boolean;
  /** Pen width, paper millimetres (absent: 0.25). */
  lineWeight?: number;
  /** Absent: continuous. */
  lineType?: string;
  /** Whether the layer prints (sheet SVG, PDF and the plot flag of its DXF layer). Absent: it prints. */
  print?: boolean;
  /** The layer group it belongs to (`LayerGroup.id`). */
  group?: string;
  /** Where the layer stands in the stack of what is drafted (`draw-order.ts`): a higher number draws above a lower one. Absent: 0. */
  order?: number;
}

export type SnapMode = 'endpoint' | 'midpoint' | 'center' | 'quadrant' | 'intersection' | 'perpendicular' | 'nearest';

export interface SnapHit {
  mode: SnapMode;
  point: Pt;
}
