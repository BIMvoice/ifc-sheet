/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The Wall: the drawing set as one surface. When a model opens on a project
 * with no sheets, the set is laid out at once (`startSet`) and the
 * model's arrival is announced; then every sheet hangs in view, and one can be
 * stepped into to be corrected where it hangs.
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from '@/i18n';
import { useNextTaskValue } from '@/hooks/useNextTaskValue';
import { useDrawingRuntime } from '@/lib/drawing/drawing-runtime';
import { isSetSheet } from '@/project/drawing-set';
import { restartDrawingSet, sectionProposals } from '@/project/drawing-set-actions';
import { startSet } from '@/set-template/start';
import { wallExtent } from '@/project/wall-extent';
import { publishSetExtent } from '@/project/set-extent';
import { useProjectStore } from '@/project/project-store';
import { useViewerStore } from '@/store';
import { batchHolds, useLoadBatch } from '@/hooks/ingest/load-batch';
import { EVENT_WALL_HUNG, emitWallHung } from '@/lib/tours/events';
import { SteppedSheet } from './SteppedSheet';
import { WallGrid } from './WallGrid';
import { WallCompare } from './WallCompare';
import { WallIntro } from './WallIntro';
import { WallNoSet } from './WallNoSet';
import { WallStart } from './WallStart';
import { WallBatch } from './WallBatch';
import { ProjectDrawer } from './ProjectDrawer';
import { IssuePanel, MissingPanel, SchedulesPanel, TitleBlockPanel } from './SetPanels';
import { SubReportReview } from './SubReportReview';
import { closeFrontPanel, setReview, stepInto, useWallNav } from './wall-nav';

export function WallView() {
  const { t } = useTranslation();
  const models = useViewerStore((s) => s.models);
  const legacy = useViewerStore((s) => s.geometryResult);
  const { geometryResult } = useDrawingRuntime();
  // The geometry arrives in batches: the starting set is laid out from the whole model, never from its first batch (#313).
  const streaming = useViewerStore((s) => s.geometryStreamingActive);
  const meshes = streaming ? null : geometryResult?.meshes ?? null;
  const loading = useViewerStore((s) => s.loading);
  const sheets = useProjectStore((s) => s.sheets);
  const views = useProjectStore((s) => s.views);
  const levels = useProjectStore((s) => s.levels);
  // Files opened together are one batch (#863): until the last is in, no set is laid out and nothing is drawn.
  const batch = useLoadBatch((s) => s.batch);
  const held = batchHolds(batch);
  // Measured in a task of its own (#154): framing the building reads every element's box (about 40 ms on a large model),
  // and the model's arrival lands in the same render that finishes the 3D, which made one long task of it. The set is laid
  // out from the same settled meshes as the extent, so it always starts from a matching pair.
  const settled = useNextTaskValue(useMemo(() => ({ levels, meshes, models, legacy, held }), [levels, meshes, models, legacy, held]));
  // Measured on the building, not on the site around it; the main body of the model when no storey holds geometry.
  const extent = useMemo(() => wallExtent(settled), [settled]);
  // The sheets frame a plan on the part of its drawing inside the room this extent gives it (`boundsInRoom`), as the engine's sheet does.
  useEffect(() => publishSetExtent(extent), [extent]);
  const settledMeshes = settled.meshes;
  // A model that has finished loading and brought no geometry never gets a set laid out (#603): say so instead of waiting.
  // A model whose geometry failed stays in `models` with `loadState: 'error'`: that is a failure to report, not an absence of geometry.
  const failed = [...models.values()].filter((m) => m.loadState === 'error');
  const loaded = [...models.values()].filter((m) => m.loadState !== 'error');
  const allFailed = failed.length > 0 && loaded.length === 0;
  const noGeometry = loaded.length > 0 && !loading && !streaming && (settledMeshes?.length ?? 0) === 0;
  // A file that is not IFC at all (plain text named .ifc) opens as a model with no entity in it: it was not read, which is not the
  // same as a model that holds no geometry, and it is said so.
  const unreadable = noGeometry && loaded.every((m) => m.ifcDataStore != null && m.ifcDataStore.entityCount === 0);
  // A file of the batch that never became a model is still named once the set is laid out from the others.
  const unread = models.size > 0 && batch?.done ? batch.files.filter((f) => f.state === 'failed' && !failed.some((m) => m.name === f.name)) : [];
  const failures = [
    ...failed.map((m) => (m.loadError ? t('wall.intro.loadFailedWhy', { name: m.name, error: m.loadError }) : t('wall.intro.loadFailed', { name: m.name }))),
    ...unread.map((f) => t('wall.batch.failedNamed', { name: f.name })),
  ];
  const [intro, setIntro] = useState(false);
  const { stepped, focus, visit, panel, review } = useWallNav();

  // A model on a project with no set sheets (interior elevations alone do not count): lay the set out as soon as the geometry is in.
  const hasSet = sheets.some(isSetSheet);
  // Models opened together load one after the other (#863): once every one of them is in, a starting set still untouched is laid out again for them all.
  const allIn = [...settled.models.values()].every((m) => !m.loadState || m.loadState === 'complete' || m.loadState === 'error');
  // The snapshot carries the hold, so the set is laid out from the models and meshes of the task the batch ended in.
  const waiting = settled.held;
  useEffect(() => {
    if (waiting) return;
    if (!hasSet && settledMeshes && settledMeshes.length > 0 && startSet(settledMeshes, extent)) setIntro(true);
    else if (hasSet && allIn && restartDrawingSet(settledMeshes, extent)) setIntro(true);
  }, [waiting, hasSet, allIn, settledMeshes, extent]);

  // The proposals read the lowest plan's rooms; they change only with the model or the plans.
  const proposals = useMemo(() => sectionProposals(settledMeshes, extent), [settledMeshes, extent, views]);
  const back = useCallback(() => stepInto(null), []);
  // Hanging goes by the event, so the tour can hang the set too (its steps skip the intro the same way).
  const hang = useCallback(() => emitWallHung(), []);
  useEffect(() => {
    const onHung = () => setIntro(false);
    window.addEventListener(EVENT_WALL_HUNG, onHung);
    return () => window.removeEventListener(EVENT_WALL_HUNG, onHung);
  }, []);
  const steppedSheet = sheets.find((s) => s.id === stepped) ?? null;
  const modelName = [...models.values()][0]?.name ?? '';

  return (
    <div className="relative h-full w-full overflow-hidden bg-[radial-gradient(ellipse_at_top,#0c2a52,#061a36_60%)] text-sky-50">
      {held && !hasSet && batch ? (
        <WallBatch batch={batch} />
      ) : models.size === 0 && !legacy ? (
        <WallStart />
      ) : sheets.length === 0 ? (
        <WallNoSet stuck={allFailed || noGeometry} message={allFailed ? failures.join(' ') : unreadable ? t('wall.intro.unreadable', { name: loaded[0]?.name ?? '' }) : noGeometry ? t('wall.intro.noGeometry', { name: loaded[0]?.name ?? '' }) : t('wall.intro.waiting')} />
      ) : intro && extent ? (
        <WallIntro modelName={modelName} extent={extent} onHang={hang} onOpenSheet={(id) => { stepInto(id); hang(); }} />
      ) : steppedSheet ? (
        <SteppedSheet key={`${steppedSheet.id}:${visit}`} sheet={steppedSheet} extent={extent} proposals={proposals} initialFocus={focus} onBack={back} onStep={(id) => stepInto(id)} />
      ) : (
        <WallGrid extent={extent} onStep={(id) => stepInto(id)} />
      )}
      {failures.length > 0 && !(allFailed && sheets.length === 0) && !(held && !hasSet) ? (
        <p role="alert" className="absolute inset-x-0 top-0 z-10 m-0 bg-red-950/90 px-4 py-2 text-center text-sm text-red-100">{failures.join(' ')}</p>
      ) : null}
      <WallCompare />
      {panel === 'drawer' ? <ProjectDrawer extent={extent} onClose={closeFrontPanel} /> : null}
      {review ? <SubReportReview scheduleId={review} onClose={() => setReview(null)} /> : null}
      {panel === 'missing' ? <MissingPanel /> : panel === 'issue' ? <IssuePanel /> : null}
      {panel === 'schedules' ? <SchedulesPanel extent={extent} /> : panel === 'title-block' ? <TitleBlockPanel /> : null}
    </div>
  );
}
