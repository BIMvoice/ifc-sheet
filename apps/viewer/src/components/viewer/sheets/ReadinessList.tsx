/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * What the model lacks (`check/readiness.ts`), in the look of the set's
 * "What is missing" list (a `SetSkin`): each line says what the IFC is missing
 * and, unless `compact`, which feature is weaker for it. Read again when a
 * model opens or closes and after an edit (`mutationVersion`), not on every render, and not when only a sheet, a view
 * or a revision changed: the model's facts are held (`heldModelFacts`). A project that opted in to the
 * ByggesaksBIM (Norway) check (#372) has its failures listed after, each able to select its element.
 */

import { useMemo } from 'react';
import { useTranslation } from '@/i18n';
import { useNextTaskValue } from '@/hooks/useNextTaskValue';
import { describeEffect, describeMissing } from '@/check/readiness-say';
import { modelReadiness, structuralReadiness, type ModelFacts } from '@/check/readiness';
import { heldModelFacts } from '@/check/readiness-read';
import { useViewerStore } from '@/store';
import { permitPackOf, setIncludeFarElements, useProjectStore } from '@/project/project-store';
import { setByggesaksbim } from '@/project/byggesaksbim-setting';
import { selectByGlobalId } from '@/check/byggesaksbim';
import { useByggesaksbim } from './useByggesaksbim';
import { subReportChecks } from '@/check/sub-report-check';
import { boqMissing, hasStructuralPlan } from '@bimvoice/ifcsheet';
import { loadedWallBearing } from '@/project/wall-bearing';
import { ruralScopeOf } from '@bimvoice/ifcsheet/urban';
import { useUrbanIndicators } from '../urban/useUrban';
import { sheetTitleBlockMisfits } from '@/check/title-block-fit';
import { useEffectiveTitleBlock } from '@/project/title-block-model';
import { useBoqArticles, useBoqResult } from '../boq/useBoq';
import type { SetSkin } from './set-skin';
import { setReview } from '../wall/wall-nav';
import { goToRoom } from '@/check/room-go';

const EMPTY_FACTS: ModelFacts = { storeys: 0, spaces: 0, elements: 0, elementsWithoutStorey: 0, elementsWithoutMaterial: 0, elementsWithoutQuantities: 0, duplicateGlobalIds: 0, duplicatedEntities: 0 };

/**
 * The findings of the models open now; null while none is open (nothing to say yet). `owners` names, for each sub-report finding in
 * the order they come, the schedule it is about (`modelReadiness` emits a duplicates finding then a gaps finding per check), so a
 * finding can open the review of that schedule.
 */
function useModelReadiness() {
  const models = useViewerStore((s) => s.models);
  const mutationVersion = useViewerStore((s) => s.mutationVersion);
  const schedules = useProjectStore((s) => s.schedules);
  const catalogue = useProjectStore((s) => s.joineryTypes);
  const mapping = useProjectStore((s) => s.joineryMapping);
  const includeFar = useProjectStore((s) => s.includeFarElements);
  const levels = useProjectStore((s) => s.levels);
  // What the bill of quantities could not state (#75); nothing while the project holds no article.
  const boqResult = useBoqResult(useBoqArticles().length > 0);
  // The values the project's own (Romanian) title block cuts short on a sheet, judged on what each sheet shows.
  const { t, locale } = useTranslation();
  const template = useProjectStore((s) => s.titleBlockTemplate);
  const sheets = useProjectStore((s) => s.sheets);
  const views = useProjectStore((s) => s.views);
  const projectName = useProjectStore((s) => s.name);
  const params = useProjectStore((s) => s.titleBlockParams);
  const revisions = useProjectStore((s) => s.revisions);
  const drafts = useProjectStore((s) => s.drafts);
  const projectFields = useEffectiveTitleBlock();
  const status = useProjectStore((s) => s.sheetStatus);
  const asIndicated = t('sheets.asIndicated');
  const misfits = useMemo(
    () => sheetTitleBlockMisfits(template, sheets, { projectFields, projectName, params, sheets, schedules, revisions, drafts, views, status, asIndicated, language: locale }),
    [template, sheets, projectFields, projectName, params, schedules, revisions, drafts, views, status, asIndicated, locale],
  );
  // The model against the simplified PAC's scope, for a project in that mode only: measured from the same indicators as everywhere, and read again as they change.
  const rural = useProjectStore((s) => permitPackOf(s) === 'pacRural');
  const urban = useUrbanIndicators(rural);
  const scope = rural && urban ? ruralScopeOf(urban.result) : undefined;
  const structural = models.size > 0 && hasStructuralPlan(views);
  const inputs = useMemo(() => ({ structural, models, mutationVersion, schedules, catalogue, mapping, includeFar, levels, boqResult, misfits, scope }), [structural, models, mutationVersion, schedules, catalogue, mapping, includeFar, levels, boqResult, misfits, scope?.levels, scope?.sd, scope?.sdAtLeast]);
  // Read in a task of its own (#154): the facts walk every element and room of the model (about 50 to 60 ms on a large
  // one), and the model's arrival changes `models` in the same render that finishes the 3D and lays the set out, so
  // reading them there made one long task of it. A list that appears reads them at once. They are read once per state
  // of the models (`heldModelFacts`): the other inputs here change while a set is issued, and the facts do not.
  const settled = useNextTaskValue(inputs);
  return useMemo(() => {
    void settled.mutationVersion; // an edit can add or remove what the facts count
    // A schedule split into parts must list every element once: the same check the card on the Wall shows.
    if (settled.models.size === 0 && settled.misfits.length === 0) return null;
    const checks = subReportChecks(settled.schedules ?? []);
    const owners = checks.flatMap((c) => [...(c.duplicates.length > 0 ? [c.parent.id] : []), ...(c.gaps.length > 0 ? [c.parent.id] : [])]);
    const findings = modelReadiness(settled.models.size === 0 ? EMPTY_FACTS : heldModelFacts(), checks, boqMissing(settled.boqResult), settled.misfits, settled.scope);
    // What the structural plans draw of walls that do not say whether they bear.
    return { findings: settled.structural ? [...findings, ...structuralReadiness(loadedWallBearing())] : findings, owners };
  }, [settled]);
}

/** The project setting that frames the views on everything again, the small far-away elements too (`framing.ts` in the engine). */
function FramingSetting({ skin }: { skin: SetSkin }) {
  const { t } = useTranslation();
  const on = useProjectStore((s) => s.includeFarElements === true);
  return (
    <div className="mt-2">
      <label className={`flex items-center gap-2 ${skin.heading}`}>
        <input type="checkbox" checked={on} aria-describedby="framing-far-hint" onChange={(e) => setIncludeFarElements(e.target.checked)} />
        <span>{t('ready.framing.label')}</span>
      </label>
      <p id="framing-far-hint" className={`m-0 ${skin.note}`}>{t('ready.framing.hint')}</p>
    </div>
  );
}

/** The project choice that runs the ByggesaksBIM (Norway) requirements over the models and lists what fails (#372). */
function ByggesaksbimSetting({ skin }: { skin: SetSkin }) {
  const { t } = useTranslation();
  const on = useProjectStore((s) => s.byggesaksbim === true);
  return (
    <div className="mt-2">
      <label className={`flex items-center gap-2 ${skin.heading}`}>
        <input type="checkbox" checked={on} aria-describedby="byggesaksbim-hint" onChange={(e) => setByggesaksbim(e.target.checked)} />
        <span>{t('ready.byggesaksbim.label')}</span>
      </label>
      <p id="byggesaksbim-hint" className={`m-0 ${skin.note}`}>{t('ready.byggesaksbim.hint')}</p>
    </div>
  );
}

/** Selects the first element a ByggesaksBIM finding names. */
function SelectLink({ guid, skin }: { guid: string; skin: SetSkin }) {
  const { t } = useTranslation();
  return <button type="button" className={`${skin.note} underline`} onClick={() => selectByGlobalId(guid)}>{t('ready.byggesaksbim.select')}</button>;
}

/** Opens the review by element of the schedule a sub-report finding is about (#186). */
function ReviewLink({ scheduleId, skin }: { scheduleId: string | undefined; skin: SetSkin }) {
  const { t } = useTranslation();
  if (!scheduleId) return null;
  return (
    <button type="button" className={`${skin.note} underline`} onClick={() => setReview(scheduleId)}>{t('wall.review.open')}</button>
  );
}

/** Opens the plan of the first room whose area is estimated and zooms to it. */
function RoomLink({ guid, skin }: { guid: string; skin: SetSkin }) {
  const { t } = useTranslation();
  return <button type="button" className={`${skin.note} underline`} onClick={() => goToRoom(guid)}>{t('ready.estimatedAreas.go')}</button>;
}

/** `foldAs`: the findings sit behind one line that says how many there are (the intro), opened by the person; absent: listed. */
export function ReadinessList({ skin, compact = false, foldAs }: { skin: SetSkin; compact?: boolean; foldAs?: (count: number) => string }) {
  const { t } = useTranslation();
  const readiness = useModelReadiness();
  const norway = useByggesaksbim();
  if (readiness === null) return null;
  const { owners } = readiness;
  const findings = [...readiness.findings, ...norway];
  let nextOwner = 0;
  const settings = compact ? null : <><FramingSetting skin={skin} /><ByggesaksbimSetting skin={skin} /></>;
  if (findings.length === 0) return compact ? null : <><p className={skin.note}>{t('ready.none')}</p>{settings}</>;
  const list = (
    <ul className="m-0 list-none p-0">
      {findings.map((f) => (
        <li key={`${f.kind}-${f.params.schedule ?? ''}-${f.params.sheet ?? ''}-${f.params.field ?? ''}-${f.params.class ?? ''}`} className="py-0.5">
          <p className={`m-0 ${compact ? skin.note : skin.heading}`}>{describeMissing(f)}</p>
          {compact ? null : <p className={`m-0 ${skin.note}`}>{describeEffect(f)}</p>}
          {f.kind === 'estimatedAreas' ? <RoomLink guid={String(f.params.first)} skin={skin} /> : null}
          {f.guids?.[0] ? <SelectLink guid={f.guids[0]} skin={skin} /> : null}
          {f.kind === 'subReportDuplicates' || f.kind === 'subReportGaps' ? <ReviewLink scheduleId={owners[nextOwner++]} skin={skin} /> : null}
        </li>
      ))}
    </ul>
  );
  if (foldAs) {
    return (
      // Its summary keeps its own Enter and Space: on the intro, Enter elsewhere opens the set.
      <details data-owns-keys data-testid="readiness-fold">
        <summary className={`cursor-pointer ${skin.note}`}>{foldAs(findings.length)}</summary>
        <div className="mt-2">{list}{settings}</div>
      </details>
    );
  }
  return <>{list}{settings}</>;
}
