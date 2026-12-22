/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * A plan, section or elevation as DXF, in model millimetres (1:1): the view
 * as its Visibility / Graphics style it — cut lines, projection, hidden
 * lines, cut hatches — with the plan's door and window symbols, its roof
 * lines, and every
 * line and annotation drafted on the view. It is drawn once into an
 * off-screen SVG with the same pens a sheet uses (`viewport-pens.ts`) and
 * written by the sheet's SVG → DXF walker (`svgToDxf`), so what a view
 * exports is what a sheet shows of it.
 */

import { Fragment } from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import type { Drawing2D } from '@ifc-lite/drawing-2d';
import { downloadFile, sanitizeFilename } from '@/lib/export/download';
import type { SectionAxisName, ViewTransform } from '@/drafting/frame';
import type { CustomLineType } from '@/drafting/line-types';
import { isGeometry, type DraftEntity, type DraftLayer } from '@/drafting/types';
import type { HatchPattern } from '@/drafting/hatch/pattern';
import type { ProjectView } from '@/project/types';
import { viewportPens } from '../sheets/viewport-pens';
import { dxfIgnore, SchemeHatchDxf } from '../sheets/SchemeHatchDxf';
import { cadPenContext } from '@/project/cad-layer-material';
import { OverlayPaths } from '../sheets/OverlayPaths';
import { solidSymbolShapes, symbolsOffLines, type PlanOverlay } from '@/project/plan-overlays';
import { appViewStyler } from '@/project/view-styler';
import { svgToDxf } from '../sheets/sheet-dxf';
import { cadKindOf, layerTags, lineTags, penTags } from '../sheets/dxf-tags';
import { shapePath } from './DraftOverlay';
import { AnnotationGraphics } from './AnnotationGraphics';
import { entityPen, layerShows, lookOf, overrideKey } from '@/drafting/styles';
import { graphicStandardOf } from '@/drafting/graphic-standard';
import { useProjectStore } from '@/project/project-store';
import { coverLinesOf, inDrawOrder, withoutHiddenOnShapes, withReferenceLayer, type LiveSymbolContext } from '@bimvoice/ifcsheet';
import { currentEntityStyles } from '@/project/model-styles';
import { liveGraphics } from '@/project/view-graphics-live';

/** Drawing metres → DXF millimetres. */
const MM: ViewTransform = { scale: 1000, x: 0, y: 0 };

interface ViewDxfInput {
  view: ProjectView;
  /** The view's drawing, already styled by its graphics (`styledDrawing`), or null. */
  drawing: Drawing2D | null;
  axis: SectionAxisName;
  drafts: readonly DraftEntity[];
  layers: readonly DraftLayer[];
  extraPatterns: readonly HatchPattern[];
  overlays: readonly PlanOverlay[];
  /** What the view's live symbols draw from (a coordinate point's label, a scale bar's ticks), as the drawing tab has it. */
  symbols?: LiveSymbolContext | null;
}

/** A drafted line with its layer's pen and what it overrides; its colour is the element's own when it overrides it (`entityPen`). */
function DraftLine({ layer, params, d, color, lineTypes }: { layer: DraftLayer | undefined; params: DraftEntity['params']; d: string; color: string; lineTypes: readonly CustomLineType[] }) {
  const pen = entityPen(layer, params, lineTypes);
  return <path {...lineTags(layer, pen.own)} d={d} stroke={params[overrideKey('color')] ? pen.color : color} strokeWidth={pen.width} fill="none" />;
}

/** The off-screen SVG `viewDxf` walks; exported for tests (the DXF walker needs a browser's path geometry). */
export function ViewSvg({ view, drawing, axis, drafts, layers, extraPatterns, overlays, symbols }: ViewDxfInput) {
  const s = useProjectStore.getState();
  const graphics = liveGraphics(view), standard = graphicStandardOf(s.graphicStandard), styleOf = currentEntityStyles();
  // Each segment once, as the view's sheets draw it: no hidden line under a symbol's solid one, no symbol line on a wall line (#1114).
  const drawn = drawing ? withoutHiddenOnShapes(drawing, solidSymbolShapes(overlays)) : null;
  const styler = drawn ? appViewStyler(graphics, drawn, standard, styleOf) : undefined;
  const pens = drawn ? viewportPens(drawn, graphics, MM, axis, extraPatterns, cadPenContext(s.cadLayers), styleOf, standard, styler, (view.scale ?? 100) / 1000) : [];
  const symbolsOnce = drawn && styler ? symbolsOffLines(overlays, coverLinesOf(drawn.lines, styler)) : overlays;
  const book = { textStyles: s.textStyles ?? [], dimStyles: s.dimStyles ?? [] };
  const drafting = withReferenceLayer(layers);
  const colour = new Map(drafting.map((l) => [l.id, layerShows(l, s.layerGroups ?? [], { view: view.hiddenLayers }) ? l.color : null]));
  const layerById = new Map(drafting.map((l) => [l.id, l]));
  const paperUnit = (view.scale ?? 100) / 1000;
  return (
    <svg xmlns="http://www.w3.org/2000/svg" width={1} height={1} overflow="visible">
      {pens.filter((p) => !p.surface).map((p, i) => (
        <Fragment key={i}>
          <path {...penTags(p.layer, p.width, !!p.dash, p.stroke ?? '#000000', p)} {...dxfIgnore(p)} d={p.d} fill="none" stroke={p.stroke ?? 'none'} strokeWidth={p.width} />
          <SchemeHatchDxf pen={p} />
        </Fragment>
      ))}
      {/* This SVG is in model millimetres: a paper millimetre of a label is the view's scale of them, as on its sheet. */}
      <OverlayPaths overlays={symbolsOnce} transform={MM} axis={axis} textScale={view.scale ?? 100} />
      {inDrawOrder(drafts, layers).map((e) => {
        const color = colour.get(e.layerId);
        if (color === null) return null;
        return isGeometry(e.shape)
          ? <DraftLine key={e.id} layer={layerById.get(e.layerId)} params={e.params} d={shapePath(e.shape, MM, axis)} color={color ?? '#000'} lineTypes={s.lineTypes ?? []} />
          : <g key={e.id} {...layerTags(layerById.get(e.layerId), cadKindOf(e.shape))}><AnnotationGraphics shape={e.shape} color={color ?? '#000'} selected={false} transform={MM} axis={axis} extraPatterns={extraPatterns} look={lookOf(book, e.params)} paperUnit={paperUnit} symbols={symbols} levelNames={view.levelNames} /></g>;
      })}
    </svg>
  );
}

/** The view's DXF document (windows-1252 bytes). */
export function viewDxf(input: ViewDxfInput): Uint8Array {
  const host = document.createElement('div');
  host.style.cssText = 'position:fixed;left:0;top:0;width:1px;height:1px;overflow:hidden;visibility:hidden;pointer-events:none';
  document.body.appendChild(host);
  const root = createRoot(host);
  try {
    flushSync(() => root.render(<ViewSvg {...input} />));
    const svg = host.querySelector('svg');
    const scale = input.view.scale ?? 100;
    // Line-type dashes are paper millimetres: at 1:1 in model mm they scale with the view.
    return svgToDxf(svg as SVGSVGElement, 0, `units: millimetres (model, 1:1), view ${input.view.name}, drawn at 1:${scale}`, scale);
  } finally {
    root.unmount();
    host.remove();
  }
}

export function exportViewDxf(input: ViewDxfInput): void {
  const name = sanitizeFilename(input.view.name, { fallback: 'view' });
  downloadFile(viewDxf(input), `${name}.dxf`, 'application/dxf');
}
