/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * "Add a drawing", in ten big choices: a plan of a storey (pick the storey),
 * a reflected ceiling plan of a storey (pick the storey), the interior
 * elevations of a room (pick the room),
 * a section (draw a line on a plan), an elevation (pick a side), a plan of one
 * discipline (structural, foundation, roof: `project/discipline-views.ts`), a
 * detail of an area (mark it on the drawing in front), a drafting view (blank,
 * or a library detail), the site plan (`siteplan/`), a cut-away axonometric
 * of a storey (`CutawayAxoForm`). A new drawing hangs on
 * the set where its kind belongs.
 */

import { useState, type ReactNode } from 'react';
import { emptyDisciplineWhy } from '@bimvoice/ifcsheet';
import { useTranslation } from '@/i18n';
import { getLocale } from '@/i18n/registry';
import { DEFAULT_PLAN_CUT_HEIGHT_M, ELEVATION_DIRECTIONS, elevationName, isPlanOf, planViewFor } from '@/project/view-defaults';
import { defaultDisciplineLevel, disciplineViewFor, DISCIPLINE_IDS, type DisciplineId } from '@/project/discipline-views';
import { nothingToDraw } from '@/project/discipline-empty';
import { addProjectView, useProjectStore } from '@/project/project-store';
import { bodyElevationDefaults } from '@/draft-set/body';
import { runAsOneUndoStep as inOneStep } from '@/drafting/draft-store';
import { draftingViewOf } from '@/drafting/drafting-view';
import { placeLibraryDetail } from '@/catalogue/detail-actions';
import type { ElevationDirection, PlanProjectView, ProjectLevel } from '@/project/types';
import { ToolIcon, type ToolIconName } from '../ifcsheet/ToolIcon';
import { addStoreyPlan } from '@/project/storey-plan';
import { interiorRooms, type InteriorRoomChoice } from '@/project/interior-elevation-actions';
import { runInteriorElevations } from '../interior-elevations-command';
import { ensureSitePlan } from '@/siteplan/site-actions';
import { CutawayAxoForm } from './CutawayAxoForm';

interface AddDrawingProps {
  /** Hang a view made or found here; the sheet it lands on is stepped into. */
  onView: (viewId: string) => void;
  /** Start drawing a section line on a plan. */
  onSection: () => void;
  /** Start marking the area of a detail on the drawing in front. */
  onDetail: () => void;
  /** Step into a sheet made here (the interior elevations of a room hang on a sheet of their own). */
  onSheet: (sheetId: string) => void;
  onClose: () => void;
}

function Choice({ icon, title, hint, disabled, onClick }: { icon: ToolIconName; title: string; hint: string; disabled?: boolean; onClick?: () => void }) {
  return (
    <button type="button" disabled={disabled} onClick={onClick} className="flex w-[180px] flex-col items-start gap-1.5 rounded-xl border border-sky-300/20 bg-white/5 p-3 text-left text-sky-50 hover:border-sky-300/70 disabled:opacity-40">
      <span className="flex h-20 w-full items-center justify-center rounded-lg bg-white text-[#0b1f3d]"><ToolIcon name={icon} size={44} accent="#0369a1" /></span>
      <span className="text-base">{title}</span>
      <span className="text-xs text-cyan-300">{hint}</span>
    </button>
  );
}

/** What the panel offers. A list longer than the window (the rooms of a block of flats) scrolls here, beside the heading and Close, which stay in view. */
function Choices({ className, children }: { className: string; children: ReactNode }) {
  return (
    <div className="-m-1 flex min-w-0 self-stretch overflow-y-auto p-1">
      <div className={`m-auto flex flex-wrap ${className}`}>{children}</div>
    </div>
  );
}

function Picks({ children }: { children: ReactNode }) {
  return <Choices className="max-w-[640px] gap-2">{children}</Choices>;
}

const pick = 'rounded-full border border-sky-300/40 px-4 py-2 text-sky-50 hover:border-sky-300 hover:bg-sky-500/10';

/** The rooms under the name of the level each is on: a block of flats has the same room names on every floor. */
function RoomPicks({ rooms, onPick }: { rooms: readonly InteriorRoomChoice[]; onPick: (renderId: number) => void }) {
  const levels = [...new Set(rooms.map((r) => r.level))];
  return (
    <Choices className="max-w-[640px] flex-col gap-5">
      {levels.map((level) => (
        <section key={level ?? ''} aria-label={level ?? undefined}>
          {level && <h3 className="mb-2 mt-0 text-sm font-normal text-cyan-300">{level}</h3>}
          <div className="flex flex-wrap gap-2">
            {rooms.filter((r) => r.level === level).map((r) => <button key={r.renderId} type="button" className={pick} onClick={() => onPick(r.renderId)}>{r.label}</button>)}
          </div>
        </section>
      ))}
    </Choices>
  );
}

export function AddDrawing({ onView, onSection, onDetail, onSheet, onClose }: AddDrawingProps) {
  const { t } = useTranslation();
  const levels = useProjectStore((s) => s.levels);
  const [step, setStep] = useState<'kinds' | 'storey' | 'side' | 'discipline' | 'drafting' | 'cutaway' | 'room'>('kinds');
  // The storey step is for a reflected ceiling plan.
  const [ceiling, setCeiling] = useState(false);
  // The discipline plan a storey is being picked for.
  const [discipline, setDiscipline] = useState<DisciplineId | null>(null);
  // Why the discipline plan last picked was not made: it would have been empty.
  const [notMade, setNotMade] = useState<string | null>(null);
  const details = useProjectStore((s) => s.details);
  const hasRooms = step === 'kinds' && interiorRooms().length > 0;

  const disciplinePlanOf = (id: DisciplineId, level: ProjectLevel): void => {
    const { views } = useProjectStore.getState();
    const existing = views.find((v): v is PlanProjectView => v.kind === 'plan' && v.discipline === id && isPlanOf(v, level, levels));
    const why = existing ? null : nothingToDraw(id, level, levels);
    setNotMade(why && `${t(`emptyDiscipline.${id}`)} ${emptyDisciplineWhy(why, getLocale())}`);
    if (!why) inOneStep(() => onView(existing?.id ?? addProjectView(disciplineViewFor(id, level, views))));
  };
  const pickDiscipline = (id: DisciplineId): void => {
    const level = defaultDisciplineLevel(id, levels);
    if (level) disciplinePlanOf(id, level);
    else { setDiscipline(id); setStep('storey'); }
  };
  const planOf = (index: number): void => {
    const { views } = useProjectStore.getState();
    const level = levels[index];
    if (discipline) return disciplinePlanOf(discipline, level);
    const existing = views.find((v): v is PlanProjectView => v.kind === 'plan' && !v.site && !v.discipline && (v.reflected === true) === ceiling && isPlanOf(v, level, levels));
    if (existing) {
      onView(existing.id);
      return;
    }
    if (ceiling) inOneStep(() => onView(addStoreyPlan(level, t('addDrawingKinds.ceilingName', { level: level.name }), DEFAULT_PLAN_CUT_HEIGHT_M, true)));
    else inOneStep(() => onView(addProjectView({ ...planViewFor(level, views, Date.now(), levels), auto: false })));
  };
  const roomsOf = step === 'room' ? interiorRooms() : [];
  const interiorOf = (renderId: number): void => {
    const sheetId = runInteriorElevations(renderId);
    if (sheetId) onSheet(sheetId);
  };
  const sideOf = (direction: ElevationDirection): void => {
    const existing = useProjectStore.getState().views.find((v) => v.kind === 'elevation' && v.direction === direction && !v.interior);
    inOneStep(() => onView(existing?.id ?? addProjectView({ kind: 'elevation', name: elevationName(direction), direction, ...bodyElevationDefaults(direction) })));
  };

  const draftingBlank = (): void => inOneStep(() => onView(addProjectView(draftingViewOf(t('wall.add.draftingName')))));
  const draftingFromLibrary = (entryId: string): void => {
    inOneStep(() => {
      const id = placeLibraryDetail(entryId);
      if (id) onView(id);
    });
  };

  return (
    <section aria-label={t('wall.add.title')} className="flex max-h-full items-center gap-8 rounded-2xl border border-sky-300/20 bg-[#0b2348]/95 p-6 shadow-2xl backdrop-blur">
      <div className="w-44 shrink-0">
        <h2 className="m-0 text-xl font-light leading-snug text-white">{t('wall.add.title')}</h2>
        <p className="mb-4 mt-3 text-2xs uppercase leading-relaxed tracking-widest text-cyan-400">{t('wall.add.kinds')}</p>
        <button type="button" onClick={step === 'kinds' ? onClose : () => { setStep('kinds'); setDiscipline(null); setCeiling(false); setNotMade(null); }} className="text-sm text-sky-300 underline-offset-4 hover:underline">{t('wall.add.close')}</button>
      </div>
      {notMade && <output className="block w-72 shrink-0 text-sm leading-snug text-amber-200">{notMade}</output>}
      {step === 'kinds' ? (
        <Choices className="max-w-[1000px] gap-4">
          <Choice icon="level" title={t('wall.add.plan')} hint={t('wall.add.planHint')} onClick={() => setStep('storey')} disabled={levels.length === 0} />
          <Choice icon="level" title={t('addDrawingKinds.ceiling')} hint={t('addDrawingKinds.ceilingHint')} onClick={() => { setCeiling(true); setStep('storey'); }} disabled={levels.length === 0} />
          <Choice icon="section" title={t('wall.add.section')} hint={t('wall.add.sectionHint')} onClick={onSection} />
          <Choice icon="symbol" title={t('wall.add.elevation')} hint={t('wall.add.elevationHint')} onClick={() => setStep('side')} />
          <Choice icon="symbol" title={t('addDrawingKinds.interior')} hint={hasRooms ? t('addDrawingKinds.interiorHint') : t('addDrawingKinds.noRooms')} onClick={() => setStep('room')} disabled={!hasRooms} />
          <Choice icon="cube" title={t('wall.add.discipline')} hint={t('wall.add.disciplineHint')} onClick={() => setStep('discipline')} disabled={levels.length === 0} />
          <Choice icon="plus" title={t('wall.add.detail')} hint={t('wall.add.detailHint')} onClick={onDetail} />
          <Choice icon="symbol" title={t('wall.add.drafting')} hint={t('wall.add.draftingHint')} onClick={() => setStep('drafting')} />
          <Choice icon="cube" title={t('cutawayAxo.add')} hint={t('cutawayAxo.addHint')} disabled={levels.length === 0} onClick={() => setStep('cutaway')} />
          <Choice icon="cube" title={t('site.add')} hint={t('site.addHint')} disabled={levels.length === 0} onClick={() => inOneStep(() => { const id = ensureSitePlan(t('site.viewName')); if (id) onView(id); })} />
        </Choices>
      ) : step === 'discipline' ? (
        <Picks>{DISCIPLINE_IDS.map((id) => <button key={id} type="button" className={pick} onClick={() => pickDiscipline(id)}>{t(`wall.add.discipline.${id}`)}</button>)}</Picks>
      ) : step === 'storey' ? (
        <Picks>{levels.map((level, i) => <button key={level.name + level.elevation} type="button" className={pick} onClick={() => planOf(i)}>{level.name}</button>)}</Picks>
      ) : step === 'room' ? (
        <RoomPicks rooms={roomsOf} onPick={interiorOf} />
      ) : step === 'cutaway' ? (
        <CutawayAxoForm onAdd={(view) => inOneStep(() => onView(addProjectView(view)))} />
      ) : step === 'drafting' ? (
        <Picks>
          <button type="button" className={pick} onClick={draftingBlank}>{t('wall.add.draftingBlank')}</button>
          {(details ?? []).map((d) => <button key={d.id} type="button" className={pick} onClick={() => draftingFromLibrary(d.id)}>{d.name}</button>)}
        </Picks>
      ) : (
        <Picks>{ELEVATION_DIRECTIONS.map((d) => <button key={d} type="button" className={pick} onClick={() => sideOf(d)}>{elevationName(d)}</button>)}</Picks>
      )}
    </section>
  );
}
