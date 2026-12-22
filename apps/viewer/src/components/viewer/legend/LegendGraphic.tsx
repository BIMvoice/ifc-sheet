/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * A legend's primitives as SVG, in paper millimetres — in its own tab and on
 * sheets alike — tagged for the DXF exporter (layer LEGEND). `useLegendLayout`
 * reads what the legend lists live: it follows the drawings, the layers, the
 * materials, the symbols and the annotation types of the project.
 */

import { memo, useMemo } from 'react';
import type { LegendConfig, ProjectLegend } from '@/catalogue/types';
import { sheetLevel, sheetNumber } from '@bimvoice/ifcsheet/names';
import { useTranslation, type TranslationKey } from '@/i18n';
import { useSheetLocale } from '@/project/units-and-numbers';
import { ATTRIBUTE_CHOICES } from '@/project/colour-scheme-choices';
import { useViewerStore } from '@/store';
import { fontFamily } from '@/drafting/styles';
import { LEGEND_CATEGORIES } from '@/catalogue/types';
import type { LegendLabels, LegendLayout, LegendPrim } from '@/legend/legend-layout';
import { layoutOf, type LegendEnv } from '@/legend/legend-env';
import { useDrawingRuntime } from '@/lib/drawing/drawing-runtime';
import { useProjectStore } from '@/project/project-store';
import { useViewDrawings } from '@/project/view-drawings';
import type { ProjectSheet } from '@/project/types';
import { penTags } from '../sheets/dxf-tags';

/** The readable name of an attribute a view can be coloured by, in the app's language. */
export const attributeLabeller = (t: (key: TranslationKey) => string) => (name: string): string | undefined =>
  (ATTRIBUTE_CHOICES as readonly string[]).includes(name) ? t(`wall.scheme.attr.${name}` as TranslationKey) : undefined;

export function useLegendLabels(): LegendLabels {
  const { t } = useTranslation();
  const locale = useSheetLocale();
  return useMemo(() => ({
    heading: Object.fromEntries(LEGEND_CATEGORIES.map((c) => [c, t(`legend.category.${c}` as TranslationKey)])) as LegendLabels['heading'],
    tool: (tool) => t(`atype.tool.${tool}` as TranslationKey),
    continued: (heading) => t('legend.continued', { heading }),
    membrane: t('legend.membrane'),
    sampleText: t('legend.sampleText'),
    sampleDimension: sheetNumber(locale, 2.5, 2, { group: false }),
    sampleLevel: sheetLevel(locale, 0),
    attribute: attributeLabeller(t),
  }), [t, locale]);
}

const NO_DRAWINGS: LegendEnv['byView'] = {};

/**
 * Everything a legend lists, as of now; a new object whenever any of it changes. `drawings` false: no legend will be laid out
 * with it, so it does not follow the views' drawings, whose every progress tick would draw the caller again (every sheet on
 * the Wall calls it, legend or not: about 800 times each on the Wall of a large model (28 sheets; 2026-12-18).
 */
function useLegendEnv(drawings = true): LegendEnv {
  const labels = useLegendLabels();
  const views = useProjectStore((s) => s.views);
  const sheets = useProjectStore((s) => s.sheets);
  const drafts = useProjectStore((s) => s.drafts);
  const layers = useProjectStore((s) => s.draftLayers);
  const table = useProjectStore((s) => s.materials);
  const annotationTypes = useProjectStore((s) => s.annotationTypes);
  const symbols = useProjectStore((s) => s.symbols);
  const patterns = useProjectStore((s) => s.hatchPatterns) ?? '';
  const textStyles = useProjectStore((s) => s.textStyles);
  const byView = useViewDrawings((s) => (drawings ? s.byView : NO_DRAWINGS));
  const meshes = useDrawingRuntime().geometryResult?.meshes;
  const viewTemplates = useProjectStore((s) => s.viewTemplates);
  // The viewer store: material names are read from the loaded models, which edits and loads change.
  const models = useViewerStore((s) => s.models);
  const mutationVersion = useViewerStore((s) => s.mutationVersion);
  return useMemo(
    () => ({ labels, views, sheets, drafts, layers, table, annotationTypes, symbols, patterns, textStyles, byView, meshes, viewTemplates }),
    // models / mutationVersion do not appear in the env but must make a new one.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [labels, views, sheets, drafts, layers, table, annotationTypes, symbols, patterns, textStyles, byView, meshes, viewTemplates, models, mutationVersion],
  );
}

/** The layout of a legend now. `placedOn` is the sheet a placed legend sits on (what a sheet-scoped legend with no sheet of its own follows). */
export function useLegendLayout(legend: LegendConfig | undefined, placedOn?: string): LegendLayout | null {
  const env = useLegendEnv();
  return useMemo(() => (legend ? layoutOf(legend, env, placedOn) : null), [legend, env, placedOn]);
}

/** The layouts of the legends placed on `sheet`, by legend id. */
export function useSheetLegends(sheet: ProjectSheet): Map<string, LegendLayout> {
  const legends = useProjectStore((s) => s.legends);
  const env = useLegendEnv((sheet.viewports ?? []).some((vp) => legends?.some((l) => l.id === vp.viewId)));
  return useMemo(() => {
    const out = new Map<string, LegendLayout>();
    for (const vp of sheet.viewports ?? []) {
      const legend = legends?.find((l) => l.id === vp.viewId);
      if (legend && !out.has(legend.id)) out.set(legend.id, layoutOf(legend, env, sheet.id));
    }
    return out;
  }, [sheet.viewports, sheet.id, legends, env]);
}

function Prim({ p }: { p: LegendPrim }) {
  if (p.kind === 'line') {
    return <line {...penTags('LEGEND', p.w, p.dash, p.color)} x1={p.x1} y1={p.y1} x2={p.x2} y2={p.y2} stroke={p.color ?? '#000'} strokeWidth={p.w} strokeDasharray={p.dash ? '1.4 0.9' : undefined} />;
  }
  if (p.kind === 'path') {
    const d = p.pts.map((q, i) => `${i ? 'L' : 'M'}${q.x.toFixed(2)},${q.y.toFixed(2)}`).join('') + (p.closed ? 'Z' : '');
    return <path {...penTags('LEGEND', p.w, p.dash, p.color)} data-dxf-fill={p.solid ? 'solid' : undefined} d={d} fill={p.fill ?? 'none'} stroke={p.color ?? '#000'} strokeWidth={p.w} strokeDasharray={p.dash ? '1.4 0.9' : undefined} strokeLinejoin="round" />;
  }
  return (
    <text {...penTags('LEGEND', 0.18)} x={p.x} y={p.y} fontSize={p.size} fontFamily={fontFamily(p.font ?? 'sans')} fontWeight={p.bold ? 700 : 400} fill="#000" textAnchor={p.anchor}>
      {p.text}
    </text>
  );
}

/** The legend at (x, y) on the paper (its top-left corner). */
export const LegendGraphic = memo(function LegendGraphic({ layout, x = 0, y = 0 }: { layout: LegendLayout; x?: number; y?: number }) {
  return (
    <g transform={x || y ? `translate(${x} ${y})` : undefined}>
      {layout.prims.map((p, i) => <Prim key={i} p={p} />)}
    </g>
  );
});

export type { ProjectLegend };
