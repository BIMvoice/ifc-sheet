/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The card for the drawing chosen on a sheet: its name, its scale (`ScaleField`), its cut
 * or depth, opening it to draw in, taking it off the sheet; and below, any
 * drawing or schedule not yet on this sheet, to place on it: a click puts it in the middle of the drawing area, and a
 * view can be dragged onto the paper instead, to land where it is let go (#168, `SheetCanvas`).
 */

import { drawingNumbers, templateKindOf } from '@bimvoice/ifcsheet';
import { useTranslation } from '@/i18n';
import { toast } from '@/components/ui/toast';
import { placeLegend } from '@/legend/legend-actions';
import { renameProjectItem, useProjectStore } from '@/project/project-store';
import { addViewport, editViewport, removeViewport } from '@/project/sheets';
import { isResizable } from '@/project/viewport-resize';
import { isFittedSchedule } from '@/project/schedule-fit';
import { PLACE_DRAG_TYPE, dropsAtTrueSize } from '@/project/viewport-drop';
import { drawingArea } from '@/project/drawing-set';
import type { ProjectSheet, SheetViewport } from '@/project/types';
import { useLegendLabels } from '../legend/LegendGraphic';
import { LegendCard } from './LegendCard';
import { hasTrueScale } from '@/project/axonometric';
import { ScaleField } from './ScaleField';
import { ViewportMarksControls } from './ViewportMarksControls';
import type { ModelExtent } from '@/project/drawing-set';
import { ScheduleContentCard } from './ScheduleContentCard';
import { ScheduleExportCard } from './ScheduleExportCard';
import { ScheduleFilterSection } from './ScheduleFilterCard';
import { ScheduleTextCard } from './ScheduleTextCard';
import { JoineryCellCard } from './JoineryCellCard';
import { JoineryDrawInCard } from './JoineryDrawInCard';
import type { JoineryDraft } from '../joinery/JoineryDraftHost';
import { SubReportCard } from './SubReportCard';
import { TypeClassificationCard } from './TypeClassificationCard';
import { BoqCard } from '../boq/BoqCard';
import { ListScheduleCard } from '../lists/ListScheduleCard';
import { ThreeDControls } from './ThreeDControls';
import { CutHeightControl, DepthControl, OverheadControl, PlanDepthControl } from './ViewControls';
import { canBeColoured, ColourSchemeCard } from './ColourSchemeCard';
import { canBePhased, PhaseCard } from './PhaseCard';
import { GraphicsCard } from './GraphicsCard';
import { HiddenElementsSection } from './HiddenElementsSection';
import { ContainersSection } from './ContainersSection';
import { startWhenAttached } from './wall-actions';
import { addKeyPlan, drawPlotBoundary } from '@/siteplan/site-actions';
import { WALL_CARD, WALL_FIELD, WALL_PILL } from './wall-type';

const field = WALL_FIELD;
const quiet = WALL_PILL;

interface ViewportCardProps {
  sheet: ProjectSheet;
  slot: SheetViewport | null;
  onOpen: (vp: SheetViewport) => void;
  onChoose: (viewportId: string | null) => void;
  /** The chosen drawing's extent, metres, once generated: says when it does not fit the sheet. */
  drawingBounds?: { min: { x: number; y: number }; max: { x: number; y: number } } | null;
  /** The model's extent: a scale change lays the sheet out again (`ScaleField`). */
  extent?: ModelExtent | null;
  /** Step into a joinery schedule's type view to draw on it (#656); without it the schedule's card offers no such way in. */
  onDrawIn?: (draft: JoineryDraft) => void;
  /** A view of the list below starts (its id) or stops (null) being dragged onto the sheet; without it nothing is draggable. */
  onDragView?: (viewId: string | null) => void;
}

export function ViewportCard({ sheet, slot, onOpen, onChoose, drawingBounds = null, extent = null, onDrawIn, onDragView }: ViewportCardProps) {
  const { t } = useTranslation();
  const views = useProjectStore((s) => s.views);
  const schedules = useProjectStore((s) => s.schedules ?? []);
  const view = views.find((v) => v.id === slot?.viewId);
  const legends = useProjectStore((s) => s.legends ?? []);
  const labels = useLegendLabels();
  const schedule = schedules.find((s) => s.id === slot?.viewId);
  const legend = legends.find((l) => l.id === slot?.viewId);
  const name = view?.name ?? schedule?.name ?? legend?.name ?? '';
  const placed = new Set((sheet.viewports ?? []).map((vp) => vp.viewId));
  const placeable = [
    // A view is sized by the model's extent, so it can be dropped at true size once the model is measured.
    ...views.filter((v) => !placed.has(v.id)).map((v) => ({ id: v.id, name: v.name, drags: !!extent && !!onDragView && dropsAtTrueSize(v) })),
    ...schedules.filter((s) => !placed.has(s.id)).map((s) => ({ id: s.id, name: s.name, drags: false })),
    ...legends.filter((l) => !placed.has(l.id)).map((l) => ({ id: l.id, name: l.name, drags: false })),
  ];

  const place = (id: string): void => {
    // A legend sets its own size, at paper size, in a free place.
    if (legends.some((l) => l.id === id)) {
      onChoose(placeLegend(sheet.id, id, labels));
      return;
    }
    const area = drawingArea(sheet);
    const scale = views.find((v) => v.id === id)?.scale ?? slot?.scale ?? 100;
    onChoose(addViewport(sheet.id, id, { x: area.x + area.w / 2, y: area.y + area.h / 2 }, scale));
  };

  return (
    <aside className={WALL_CARD}>
      {slot ? (
        <>
          <p className="m-0 text-2xs font-medium uppercase tracking-widest text-cyan-400">{t('wall.vp.eyebrow')}</p>
          <label className="mt-2 block text-xs text-sky-200">
            {t('wall.project.rename')}
            <input key={slot.viewId} className={field} defaultValue={name} onBlur={(e) => renameProjectItem(slot.viewId, e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }} />
          </label>
          {legend ? <LegendCard legend={legend} /> : (
            <>
              <label className="mt-4 block text-xs text-sky-200">
                {t('wall.vp.drawingNumber')}
                <input
                  key={`${slot.id}:${slot.drawingNumber ?? ''}`} className={field} defaultValue={slot.drawingNumber ?? ''}
                  placeholder={drawingNumbers({ viewports: (sheet.viewports ?? []).map((vp) => (vp.id === slot.id ? { ...vp, drawingNumber: undefined } : vp)) }, new Set(views.map((v) => v.id))).get(slot.id) ?? ''}
                  onBlur={(e) => editViewport(sheet.id, slot.id, { drawingNumber: e.target.value.trim() || undefined })}
                  onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}
                />
              </label>
              {hasTrueScale(view) ? <ScaleField sheet={sheet} slot={slot} view={view} bounds={drawingBounds} extent={extent} /> : null}
            </>
          )}
          {view ? <ViewportMarksControls sheet={sheet} slot={slot} view={view} /> : null}
          {schedule ? <SubReportCard key={`${schedule.id}:sub`} schedule={schedule} /> : null}
          {schedule ? <BoqCard key={`${schedule.id}:boq`} schedule={schedule} /> : null}
          {schedule ? <TypeClassificationCard key={`${schedule.id}:class`} schedule={schedule} /> : null}
          {schedule ? <ListScheduleCard key={`${schedule.id}:list`} schedule={schedule} /> : null}
          {schedule ? <ScheduleContentCard key={`${schedule.id}:content`} schedule={schedule} /> : null}
          {schedule ? <ScheduleFilterSection key={`${schedule.id}:filter`} schedule={schedule} /> : null}
          {schedule ? <ScheduleTextCard key={`${schedule.id}:text`} schedule={schedule} /> : null}
          {schedule ? <JoineryCellCard key={`${schedule.id}:cell`} schedule={schedule} /> : null}
          {schedule && onDrawIn && (schedule.kind === 'all' || schedule.kind === 'door' || schedule.kind === 'window') ? <JoineryDrawInCard key={`${schedule.id}:drawin`} schedule={schedule} onDrawIn={onDrawIn} /> : null}
          {schedule ? <ScheduleExportCard key={`${schedule.id}:export`} schedule={schedule} /> : null}
          {view?.kind === '3d' ? <ThreeDControls view={view} slot={slot} bounds={drawingBounds} /> : null}
          {view?.kind === 'plan' ? <div className="mt-4"><CutHeightControl view={view} /></div> : null}
          {view?.kind === 'plan' && !view.reflected ? (
            <div className="mt-4 flex flex-col gap-4 border-t border-sky-300/20 pt-4">
              <OverheadControl view={view} />
              <div className="border-t border-sky-300/20 pt-4"><PlanDepthControl view={view} /></div>
            </div>
          ) : null}
          {view ? <GraphicsCard key={`${view.id}:${slot.id}`} sheet={sheet} slot={slot} view={view} /> : null}
          {view && templateKindOf(view) !== null ? <ContainersSection key={`${view.id}:containers`} view={view} onNewDrawing={(id) => { place(id); toast.success(t('wall.containers.placed', { name: useProjectStore.getState().views.find((v) => v.id === id)?.name ?? '' })); }} /> : null}
          {view && templateKindOf(view) !== null ? <HiddenElementsSection key={`${view.id}:hidden`} view={view} /> : null}
          {canBeColoured(view) ? <ColourSchemeCard key={view.id} sheet={sheet} view={view} /> : null}
          {canBePhased(view) ? <PhaseCard key={`${view.id}:phases`} view={view} /> : null}
          {view?.kind === 'section' || view?.kind === 'elevation' ? <div className="mt-4"><DepthControl view={view} /></div> : null}
          <div className="mt-4 flex flex-wrap gap-2">
            {view ? <button type="button" className={quiet} onClick={() => onOpen(slot)}>{t('wall.vp.open')}</button> : null}
            {(isResizable(view) || (isFittedSchedule(schedule) && (slot.page ?? 0) === 0)) && slot.width > 0 && slot.height > 0 ? (
              <button type="button" className={quiet} onClick={() => editViewport(sheet.id, slot.id, { width: 0, height: 0, center: null })}>{t('wall.vp.fit')}</button>
            ) : null}
            {view?.kind === 'plan' && view.site ? <button type="button" className={quiet} onClick={() => { drawPlotBoundary(slot.viewId, startWhenAttached); onOpen(slot); }}>{t('site.drawBoundary')}</button> : null}
            {view?.kind === 'plan' && !slot.keyPlanOf ? <button type="button" className={quiet} onClick={() => onChoose(addKeyPlan(sheet, slot, drawingBounds))}>{t('site.keyPlan.add')}</button> : null}
            <button type="button" className={quiet} onClick={() => { removeViewport(sheet.id, slot.id); onChoose(null); }}>{t('wall.vp.remove')}</button>
            <button type="button" className={quiet} onClick={() => onChoose(null)}>{t('wall.vp.done')}</button>
          </div>
        </>
      ) : (
        <p className="m-0 text-sm text-sky-200">{t('wall.vp.none')}</p>
      )}
      {placeable.length > 0 ? (
        <section className="mt-5 border-t border-sky-300/20 pt-4 text-xs text-sky-200" aria-labelledby="wall-vp-place">
          <p id="wall-vp-place" className="m-0">{t('wall.vp.place')}</p>
          {placeable.some((p) => p.drags) ? <p className="m-0 mt-1 text-2xs text-sky-200/70">{t('wall.drop.hint')}</p> : null}
          <ul className="m-0 mt-2 flex max-h-48 list-none flex-col gap-1 overflow-y-auto p-0">
            {placeable.map((p) => (
              <li key={p.id}>
                <button
                  type="button"
                  data-place-item={p.id}
                  draggable={p.drags}
                  className={`${quiet} w-full text-left ${p.drags ? 'cursor-grab active:cursor-grabbing' : ''}`}
                  title={p.drags ? t('wall.drop.title') : undefined}
                  onClick={() => place(p.id)}
                  onDragStart={p.drags ? (e) => {
                    e.dataTransfer.setData(PLACE_DRAG_TYPE, p.id);
                    e.dataTransfer.effectAllowed = 'copy';
                    onDragView?.(p.id);
                  } : undefined}
                  onDragEnd={p.drags ? () => onDragView?.(null) : undefined}
                >
                  {p.name}
                </button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </aside>
  );
}
