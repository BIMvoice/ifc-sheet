/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The layers of an issued sheet. The sheet SVG says what each element is with
 * the same `data-dxf-layer` tag the DXF export reads (`sheets/dxf-tags.ts`):
 * the frame, the title block and the view titles; the generated drawing's pens
 * (cut, seen, hidden, fills, hatching); schedules, legends and road drawings;
 * and, for anything drafted, the drafting layer's own name. Elements with no
 * tag are the sheet itself.
 *
 * `layerRuns` cuts a sheet into runs of consecutive elements on one layer, in
 * the order they are drawn, each run an SVG of its own that keeps its
 * ancestors (transforms, clips) and the shared definitions. Drawn one after
 * another, the runs paint exactly what the whole sheet paints: stacking order
 * is the document order, whatever the layers are.
 *
 * Given which elements are line work (`pdf-direct.ts`), a run holds either line
 * work, as the sheet's own elements to write straight into the page, or the rest,
 * as an SVG for svg2pdf: a run is cut where the kind changes too, so the order
 * drawn is still the document's.
 */

/** Where a layer sits in the layers panel of a PDF reader. */
export type LayerGroup = 'sheet' | 'drawing' | 'schedules' | 'drafting';

export interface LayerRef {
  group: LayerGroup;
  /** The role tag (`CUT`, `FRAME`, ...) or, for drafting, the drafting layer's name. */
  key: string;
}

/** The groups of the roles the sheet's own code tags; a tag outside this table is a drafting layer's name. */
export const ROLE_LAYERS: Readonly<Record<string, LayerGroup>> = {
  SHEET: 'sheet', FRAME: 'sheet', TITLEBLOCK: 'sheet', 'VIEWPORT-LABELS': 'sheet',
  FILL: 'drawing', HATCH: 'drawing', HIDDEN: 'drawing', SEEN: 'drawing', CUT: 'drawing',
  SYMBOLS: 'drawing', ROOF: 'drawing', MEMBRANE: 'drawing', ROAD: 'drawing',
  SCHEDULE: 'schedules', 'SCHEDULE-SYMBOLS': 'schedules', LEGEND: 'schedules',
};

/** A tag's layer: a known role, a road drawing's layer, or a drafting layer. */
export function layerOf(tag: string | null): LayerRef {
  if (tag === null) return { group: 'sheet', key: 'SHEET' };
  const group = ROLE_LAYERS[tag] ?? (tag.startsWith('C-ROAD-') ? 'schedules' : 'drafting');
  return { group, key: tag };
}

export interface LayerRun {
  layer: LayerRef;
  /** A standalone SVG with only this run's elements (and the sheet's definitions). */
  svg: SVGSVGElement;
}

/** A run of line work: the sheet's own elements, in order, each still under its ancestors in the sheet. */
export interface LineRun {
  layer: LayerRef;
  lines: Element[];
}

const NS = 'http://www.w3.org/2000/svg';
/** Elements that define things other elements use; they draw nothing themselves. */
const DEFINITIONS = new Set(['defs', 'clippath', 'mask', 'pattern', 'marker', 'symbol', 'style', 'lineargradient', 'radialgradient', 'filter', 'title', 'desc', 'metadata']);

const tagOf = (el: Element) => el.getAttribute('data-dxf-layer');

interface Unit { el: Element; layer: LayerRef; line: boolean }

/** Whether a group holds line work, itself or in a group inside it. */
/**
 * How much line work a tagged group holds, in characters of `d` and `points`, counted up to `enough`. Taking a group
 * apart costs an svg2pdf run for each stretch of its other children (a copy of the sheet's definitions, a parse, a
 * marked-content pair), so only a group whose lines outweigh that is taken apart: a pen's line work, not a tag or a
 * dimension of a few lines (measured 2026-12-21: an annotated set's PDF took twice as long with every tagged group apart).
 */
export const LINE_WORK_TO_SPLIT = 20_000;
const lineWork = (group: Element, isLine: (el: Element) => boolean, enough: number): number => {
  let sum = 0;
  for (const c of Array.from(group.children)) {
    if (isLine(c)) sum += c.localName.toLowerCase() === 'line' ? 40 : 1 + (c.getAttribute('d') ?? c.getAttribute('points') ?? '').length;
    else if (c.localName.toLowerCase() === 'g') sum += lineWork(c, isLine, enough - sum);
    if (sum >= enough) break;
  }
  return sum;
};
const holdsLine = (group: Element, isLine: (el: Element) => boolean, splitAt: number): boolean => lineWork(group, isLine, splitAt) >= splitAt;

/**
 * The drawn elements in document order, each with its layer: a tagged element carries its whole subtree. With `isLine`,
 * a tagged group that holds line work is taken apart into its children, each on the group's layer, so its lines can go
 * straight to the page while its text and the rest stay with svg2pdf.
 */
function unitsOf(root: Element, out: Unit[], definitions: Element[], isLine?: (el: Element) => boolean, carried?: LayerRef, splitAt = LINE_WORK_TO_SPLIT): void {
  for (const child of Array.from(root.children)) {
    const name = child.localName.toLowerCase();
    if (DEFINITIONS.has(name)) {
      definitions.push(child);
      continue;
    }
    const tag = carried ? null : tagOf(child);
    const layer = carried ?? (tag !== null ? layerOf(tag) : undefined);
    if (layer) {
      if (isLine && name === 'g' && holdsLine(child, isLine, splitAt)) unitsOf(child, out, definitions, isLine, layer, splitAt);
      else out.push({ el: child, layer, line: isLine?.(child) ?? false });
    } else if (name === 'g' || name === 'a' || name === 'svg') unitsOf(child, out, definitions, isLine, undefined, splitAt);
    else out.push({ el: child, layer: layerOf(null), line: isLine?.(child) ?? false });
  }
}

/**
 * The sheet as runs of consecutive elements on one layer. Definitions are shared by every run; nothing is left out.
 * With `isLine`, the elements it says yes to come as runs of their own (`LineRun`), not as SVG.
 */
export function layerRuns(sheet: SVGSVGElement): LayerRun[];
export function layerRuns(sheet: SVGSVGElement, isLine: (el: Element) => boolean, splitAt?: number): (LayerRun | LineRun)[];
export function layerRuns(sheet: SVGSVGElement, isLine?: (el: Element) => boolean, splitAt = LINE_WORK_TO_SPLIT): (LayerRun | LineRun)[] {
  const units: Unit[] = [];
  const definitions: Element[] = [];
  unitsOf(sheet, units, definitions, isLine, undefined, splitAt);
  const groups: { layer: LayerRef; line: boolean; els: Element[] }[] = [];
  for (const u of units) {
    const last = groups.at(-1);
    if (last && last.line === u.line && last.layer.group === u.layer.group && last.layer.key === u.layer.key) last.els.push(u.el);
    else groups.push({ layer: u.layer, line: u.line, els: [u.el] });
  }
  return groups.map(({ layer, line, els }) => (line ? { layer, lines: els } : { layer, svg: runSvg(sheet, definitions, els) }));
}

/** A copy of the sheet's root holding the definitions and `els`, each under copies of its ancestors. */
function runSvg(sheet: SVGSVGElement, definitions: readonly Element[], els: readonly Element[]): SVGSVGElement {
  const root = sheet.cloneNode(false) as SVGSVGElement;
  if (definitions.length > 0) {
    const defs = sheet.ownerDocument.createElementNS(NS, 'defs');
    for (const d of definitions) defs.appendChild(d.cloneNode(true));
    root.appendChild(defs);
  }
  const copies = new Map<Element, Element>([[sheet, root]]);
  const ensure = (el: Element): Element => {
    const known = copies.get(el);
    if (known) return known;
    const copy = el.cloneNode(false) as Element;
    (el.parentElement ? ensure(el.parentElement) : root).appendChild(copy);
    copies.set(el, copy);
    return copy;
  };
  for (const el of els) (el.parentElement ? ensure(el.parentElement) : root).appendChild(el.cloneNode(true));
  return root;
}
