/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Door swings and window glazing on a floor plan tab (`drafting/opening-symbols.ts`),
 * and the opening marks of typed or mapped doors and windows on an elevation
 * or section tab, drawn over the generated drawing in its ink.
 */

import { memo, useMemo } from 'react';
import type { Drawing2D, SectionPlaneConfig } from '@ifc-lite/drawing-2d';
import { useDrawingRuntime } from '@/lib/drawing/drawing-runtime';
import type { SectionAxisName, ViewTransform } from '@/drafting/frame';
import { useProjectStore } from '@/project/project-store';
import { viewElevationSymbols, viewOpeningSymbols, visibleEntities } from '@/project/view-symbols';
import type { DraftShape } from '@/drafting/types';
import { phaseMeshes } from '@/project/phase-view';
import { renderIdGlobalId } from '@/project/element-guid';
import { withoutHiddenElementMeshes } from '@/project/view-element-filter';
import type { DetailLevel, OpeningSymbol, ProjectLevel } from '@bimvoice/ifcsheet';
import type { ViewGraphics } from '@/project/types';
import type { PhaseView } from '@/project/view-graphics';
import { shapePath } from './DraftOverlay';
import { DoorFlipButtons } from './DoorFlipButtons';
import { planSymbolsOn } from '@bimvoice/ifcsheet/plan-symbols';
import { elevationSymbolOptions, PANE_CLASS, paneGeometry, panePaintOf } from '@bimvoice/ifcsheet';
import { parsePat } from '@/drafting/hatch/pattern';

const NO_FLIPS: Record<string, number> = {};

interface Props {
  /** The view's plane (world units); null draws nothing. */
  plane: SectionPlaneConfig | null;
  /** An elevation's / section's drawing: its symbols go on the doors and windows it shows. */
  drawing?: Drawing2D | null;
  /** Upper-case IFC classes the view hides (`hiddenClasses`). */
  hidden: ReadonlySet<string>;
  /** The view's phases: the doors and windows of a phase it does not show have no symbol. */
  phases?: PhaseView | null;
  /** The view's graphics: a door or window it hides element by element (#33) has no symbol. */
  graphics?: ViewGraphics;
  /** The view's detail level (#444): coarse and medium simplify the openings. */
  detail?: DetailLevel;
  /** A plan's own storey: the doors and windows the host-wall rule draws (#586). */
  level?: ProjectLevel;
  transform: ViewTransform;
  axis: SectionAxisName;
  /** The symbols, when the view has made them already (a plan's); absent: made here. */
  symbols?: OpeningSymbol[];
}

/** What the drafting view draws of a view's doors and windows: a plan's symbols, or an elevation's / section's on what its `drawing` shows; none without a plane. */
export function useOpeningSymbols({ plane, drawing, hidden, phases, graphics, detail = 'fine', level }: Omit<Props, 'transform' | 'axis' | 'symbols'>): OpeningSymbol[] {
  const { geometryResult } = useDrawingRuntime();
  const flips = useProjectStore((s) => s.symbolFlips) ?? NO_FLIPS;
  // Symbols follow the catalogue and the symbol mapping too.
  const catalogue = useProjectStore((s) => s.joineryTypes);
  const mapping = useProjectStore((s) => s.joineryMapping);
  // And the direction of the opening lines (#870).
  const convention = useProjectStore((s) => s.openingLines);
  return useMemo(
    () => {
      if (!plane || !geometryResult?.meshes) return [];
      const meshes = withoutHiddenElementMeshes(phaseMeshes(geometryResult.meshes, phases ?? null), graphics, renderIdGlobalId) ?? geometryResult.meshes;
      if (plane.axis === 'y') return viewOpeningSymbols(meshes, plane, flips, hidden, detail, level, planSymbolsOn(graphics));
      return drawing ? viewElevationSymbols(meshes, plane, visibleEntities(drawing), hidden, flips, detail, elevationSymbolOptions(graphics)) : [];
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps -- catalogue / mapping / convention are read through the project store
    [plane, drawing, geometryResult, flips, hidden, phases, graphics, detail, level, catalogue, mapping, convention],
  );
}

export const OpeningSymbolsLayer = memo(function OpeningSymbolsLayer({ plane, drawing, hidden, phases, graphics, detail = 'fine', level, transform, axis, symbols: given }: Props) {
  // A plan's symbols come from the view, which also cuts its hidden lines at the windows' frames (`window-hidden.ts`); made here otherwise.
  const made = useOpeningSymbols({ plane: given ? null : plane, drawing, hidden, phases, graphics, detail, level });
  const symbols = given ?? made;
  const flips = useProjectStore((s) => s.symbolFlips) ?? NO_FLIPS;
  // The panes of the windows, painted as the view says (#980): drawn under the symbols, the colour a little see-through so the drawing's own lines show.
  const patternText = useProjectStore((s) => s.hatchPatterns ?? '');
  const panes = useMemo(() => (plane && plane.axis !== 'y' ? paneGeometry(symbols, panePaintOf(graphics), parsePat(patternText).patterns) : null), [plane, symbols, graphics, patternText]);
  if (symbols.length === 0) return null;
  const path = (shapes: DraftShape[]) => shapes.map((s) => shapePath(s, transform, axis)).join('');
  // A symbol turned on this drawing (#491) is drawn in the accent colour here (the sheet, PDF and DXF print it as the others).
  const turned = (s: (typeof symbols)[number]) => { const guid = plane?.axis === 'y' && Object.keys(flips).length > 0 ? renderIdGlobalId(s.id) : null; return !!guid && !!flips[guid]; };
  const group = (list: typeof symbols) => ({
    thin: path(list.flatMap((s) => s.shapes)), heavy: path(list.flatMap((s) => s.heavy ?? [])), dashed: path(list.flatMap((s) => s.dashed ?? [])),
  });
  const draw = (g: ReturnType<typeof group>, cls: string, attr?: string) => (
    <g className={cls} {...(attr ? { [attr]: '' } : {})}>
      <path d={g.thin} fill="none" stroke="currentColor" strokeWidth={0.75} />
      {g.heavy ? <path d={g.heavy} fill="none" stroke="currentColor" strokeWidth={1.4} /> : null}
      {g.dashed ? <path d={g.dashed} fill="none" stroke="currentColor" strokeWidth={0.75} strokeDasharray="4 3" /> : null}
    </g>
  );
  return (
    <>
    <svg data-opening-symbols className="absolute inset-0 h-full w-full pointer-events-none text-zinc-800 dark:text-zinc-200" aria-hidden="true">
      {panes ? (
        <g data-window-panes data-class={PANE_CLASS}>
          {panes.fill ? <path d={path(panes.loops.map((pts) => ({ type: 'polyline', pts, closed: true })))} fill={panes.fill} fillOpacity={0.6} fillRule="evenodd" stroke="none" /> : null}
          {panes.segments.length > 0 ? <path d={path(panes.segments.map((s) => ({ type: 'line', a: s.a, b: s.b })))} fill="none" stroke="currentColor" strokeWidth={0.5} /> : null}
        </g>
      ) : null}
      {draw(group(symbols.filter((s) => !turned(s))), '')}
      {draw(group(symbols.filter(turned)), 'text-primary', 'data-flipped-symbols')}
    </svg>
    {plane?.axis === 'y' ? <DoorFlipButtons symbols={symbols} transform={transform} axis={axis} /> : null}
    </>
  );
});
