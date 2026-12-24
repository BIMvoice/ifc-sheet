/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * What a drafting view says over its canvas, and a viewport over its sheet: its viewport's state
 * (`ViewportState`), or, for a discipline plan that draws no element of the
 * model, why it is blank and what would appear on it.
 *
 * Screen only, as `ViewportState`: HTML beside the paper's SVG, so no print,
 * export or sheet carries it.
 */

import { useMemo } from 'react';
import { useTranslation } from '@/i18n';
import { viewOmits } from '@/project/discipline-facts';
import { useProjectStore } from '@/project/project-store';
import type { ProjectView } from '@/project/types';
import type { ViewDrawingEntry } from '@/project/view-drawings';
import { viewportState } from '@/project/viewport-state';
import { useViewerStore } from '@/store';
import { ViewportState } from '../wall/ViewportState';

interface Props {
  entry: ViewDrawingEntry;
  view: ProjectView;
  /** How many door and window symbols the view draws over its drawing. */
  symbols: number;
  /** One line, for a viewport on a sheet; the view itself says what would appear. */
  short?: boolean;
}

export function DrawingStateNote({ entry, view, symbols, short = false }: Props) {
  const { t } = useTranslation();
  const levels = useProjectStore((s) => s.levels);
  const models = useViewerStore((s) => s.models);
  const edits = useViewerStore((s) => s.mutationVersion);
  const discipline = view.kind === 'plan' ? view.discipline : undefined;
  const state = viewportState(entry, view.kind);
  // Asked of the whole generated drawing: an element the view hides by its graphics is still in the model. A drawing that holds
  // nothing at all keeps `emptyCut`'s message.
  const empty = useMemo(() => {
    void levels; void models; void edits;
    if (!discipline || state.kind !== 'ready' || symbols > 0 || !entry.drawing) return false;
    const omits = viewOmits(view);
    if (!omits) return false;
    return ![...entry.drawing.lines, ...entry.drawing.cutPolygons].some((item) => !omits(item.entityId, item.ifcType));
  }, [discipline, state.kind, symbols, entry.drawing, view, levels, models, edits]);
  if (!discipline || !empty) return <ViewportState state={state} />;
  return (
    <output data-empty-discipline={discipline} className="pointer-events-none absolute inset-0 flex items-center justify-center overflow-hidden p-2 text-center">
      <span className="max-w-md rounded-md bg-white/90 px-3 py-2 text-xs text-zinc-700 shadow">{t(short ? 'drafting.emptyDiscipline.short' : (`drafting.emptyDiscipline.${discipline}` as const))}</span>
    </output>
  );
}
