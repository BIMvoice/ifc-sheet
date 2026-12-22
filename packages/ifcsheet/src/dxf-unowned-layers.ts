/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The element layer standard for what carries no element (the last item of CAD-ready DXF, ROADMAP milestone 2). By element a wall is on
 * A-WALL-EXTR, but the frame, the title block, the view titles, the north arrows, a legend, a schedule, a grid, a hatch no element owns
 * were still on the layer of the pen that draws them (FRAME, TITLEBLOCK, VIEWPORT-LABELS, HATCH, ...), names that mean nothing in an
 * office's layer list. Each now goes on a layer named for what it is, in the standard's style: the sheet's own furniture and every mark
 * under A-ANNO, what belongs to the building or the site under its discipline.
 *
 * The drawing knows these things only by the layer tag their pen carries (`data-dxf-layer`, `penTags`), so the table is by that tag,
 * and `unownedLayerRules` turns it into CAD layer rules (`cad-layers.ts`) matched by `source` and by `pen`: the tag must be a pen's of
 * the drawing itself (`data-dxf-pen`, which only `penTags` sets). A drafting layer's tag is the name a person gave it and a DXF
 * underlay's is its file's layer name, and either may be one of these words in any case ("Grid", "frame", "HATCH", "ROAD"): neither is
 * a pen, so each keeps its name. The rules go last in `elementLayerRules`: an element's class, a drafted annotation's kind and the
 * reference marks are all asked first, so a window pane's hatch is still on A-GLAZ and a room's colour on A-AREA. One table for the
 * engine's sheets and the app's, which resolve a layer through the same rules; the app's tags are held to it by
 * `apps/viewer/src/components/viewer/sheets/unowned-layers.app.test.tsx`, which draws them with the app's own components.
 *
 * What still keeps its pen layer by element, because nothing more is known about it:
 * - CUT, SEEN, HIDDEN and FILL with no element (`PEN_ONLY_LAYERS`): a line or a cut face the drawing has no element for. It is part of
 *   the model, not an annotation, and no element's layer can be told for it; a guessed one would be wrong (a symbol of no class once
 *   went to the doors).
 * - SHEET (`PEN_ONLY_LAYERS`): what the sheet drew with no tag at all. In the engine that includes a DXF underlay's lines, which
 *   `ifcsheet build --dxf` writes untagged; only the app's DXF keeps the layers of the underlay's file.
 * - An element whose class the standard has no row for (IfcRamp, IfcPile, IfcChimney, ...): its lines keep CUT, SEEN and HIDDEN, and
 *   its hatch, symbol and colour keep HATCH, SYMBOLS and COLOUR beside them. The rows for those three tags are for what has no
 *   element at all (`NO_ELEMENT_ONLY`).
 * - A road drawing's own tags (C-ROAD-AXIS, C-ROAD-GRID, C-ROAD-TEXT, ...: the app's profile and cross sections): already names in the
 *   standard's style, with no row here, written as they are.
 */

import type { CadLayerRule } from './cad-layers.js';

/** A pen's layer tag, and the layer of the element standard for what it draws when no element, kind or reference mark says more. */
export const UNOWNED_LAYERS: readonly (readonly [source: string, layer: string])[] = [
  // The sheet itself.
  ['FRAME', 'A-ANNO-TTLB-BORD'],
  ['TITLEBLOCK', 'A-ANNO-TTLB'],
  ['REVISION-TABLE', 'A-ANNO-REVS'],
  // View titles with their number rings, and the sheet's notes.
  ['VIEWPORT-LABELS', 'A-ANNO-TITL'],
  // North arrows and scale bars.
  ['SITE-SYMBOLS', 'A-ANNO-NRTH'],
  ['LEGEND', 'A-ANNO-LEGN'],
  ['SCHEDULE', 'A-ANNO-SCHD'],
  ['SCHEDULE-SYMBOLS', 'A-ANNO-SCHD-SYMB'],
  ['KEY-PLAN', 'A-ANNO-KEYP'],
  // An opening's symbol whose kind names no class (a door's is on A-DOOR-SYMB), beside the marks; a hatch no element owns, with the drafted hatches.
  ['SYMBOLS', 'A-ANNO-SYMB-OPNG'],
  ['HATCH', 'A-ANNO-PATT'],
  // A colour scheme's fills that name no class (a room's has IfcSpace and is on A-AREA).
  ['COLOUR', 'A-AREA-PATT'],
  // The building: the grid's axes and bubbles, a membrane's line in a cut, the roof drawn over a plan.
  ['GRID', 'A-GRID'],
  ['MEMBRANE', 'A-DETL-MEMB'],
  ['ROOF', 'A-ROOF-OTLN'],
  // The site.
  ['ROAD', 'C-ROAD'],
  ['SITE-FOOTPRINT', 'C-BLDG'],
  ['SITE-SETBACKS', 'C-PROP-SBCK'],
  ['SITE-BALANCE', 'C-ANNO-SCHD'],
  ['CONTOUR-LABELS', 'C-TOPO-TEXT'],
];

/**
 * The layer tags that stay as they are by element when no element is known: the drawing's own pens for a line or a cut face it has no
 * element for, and the sheet's untagged rest. Not the whole of what has no row in `UNOWNED_LAYERS`: a road drawing's own tags
 * (C-ROAD-...) have none either and are written as they are (the header says why).
 */
export const PEN_ONLY_LAYERS: readonly string[] = ['CUT', 'SEEN', 'HIDDEN', 'FILL', 'SHEET'];

/**
 * The tags an element's pen carries too (its material hatch, its opening symbol, a scheme's fill of it): their rows are only for what
 * has no element at all. An element whose class has no row keeps the pen's layer for them, as its cut and seen lines do, and is not
 * moved to the layer of "a hatch no element owns".
 */
const NO_ELEMENT_ONLY: ReadonlySet<string> = new Set(['SYMBOLS', 'HATCH', 'COLOUR']);

/**
 * `UNOWNED_LAYERS` as rules of the element layer standard, one per layer tag: matched by `source` on a pen of the drawing itself
 * (`pen`), never on a drafting layer's or an underlay layer's name, and for `NO_ELEMENT_ONLY` only with no IFC class (`noElement`).
 */
export function unownedLayerRules(): CadLayerRule[] {
  return UNOWNED_LAYERS.map(([source, layer]) => ({ id: `aia-unowned-${source.toLowerCase()}`, source, pen: true, ...(NO_ELEMENT_ONLY.has(source) ? { noElement: true } : {}), layer }));
}
