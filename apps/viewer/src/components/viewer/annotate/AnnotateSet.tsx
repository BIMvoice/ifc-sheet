/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/** "Annotate the set" in IfcSheet's top bar, and the panel it opens (#333). */

import { X } from 'lucide-react';
import { useTranslation } from '@/i18n';
import { useEffect, useState } from 'react';
import { choicesFrom, hasChoices, type AnnotateCommand } from '@/annotate-set/choices';
import { deleteAnnotationPreset, effectiveOptions, saveAnnotationPreset } from '@/annotate-set/presets';
import type { TagParts } from '@bimvoice/ifcsheet';
import { targetViews } from '@/annotate-set/annotate-set';
import { applyAnnotationPreset, missingModel, runAnnotateSet, stopAnnotateSet, switchCommand, switchRegister, switchTagPart, useAnnotatePanel } from '@/annotate-set/store';
import { useProjectStore } from '@/project/project-store';
import { useViewerStore } from '@/store';
import { closeFrontPanel, setPanel, useWallNav } from '../wall/wall-nav';
import { HEADER_PILL, WALL_PILL } from '../wall/wall-type';
import { AnnotateProblem } from './AnnotateProblem';
import { AnnotateSummary } from './AnnotateSummary';
import { AnnotateScopeChoice, RUN_LABEL } from './AnnotateScope';
import { effectiveScope, resetScope, scopeViewIds, useAnnotateScope, useAnnotateWhere } from '@/annotate-set/scope';
import { LabelPresets } from './LabelPresets';

const CHOICES: readonly { command: AnnotateCommand; label: 'wall.annotate.tagall' | 'wall.annotate.dimall' | 'wall.annotate.levelall' }[] = [
  { command: 'tagall', label: 'wall.annotate.tagall' },
  { command: 'dimall', label: 'wall.annotate.dimall' },
  { command: 'levelall', label: 'wall.annotate.levelall' },
];

const TAG_PARTS: readonly { part: keyof TagParts; label: 'wall.annotate.part.doors' | 'wall.annotate.part.windows' | 'wall.annotate.part.rooms' }[] = [
  { part: 'doors', label: 'wall.annotate.part.doors' },
  { part: 'windows', label: 'wall.annotate.part.windows' },
  { part: 'rooms', label: 'wall.annotate.part.rooms' },
];

const frame = 'absolute inset-y-0 right-0 z-20 flex w-96 flex-col border-l border-sky-300/20 bg-[#08214a] text-sky-50 shadow-2xl';

function AnnotatePanel() {
  const { t } = useTranslation();
  const { on, tagParts, register, running, summary, problem } = useAnnotatePanel();
  const presets = useProjectStore((s) => s.annotationPresets) ?? [];
  const [name, setName] = useState('');
  // The views the choice runs on; read again when the set changes.
  useProjectStore((s) => s.views);
  const choices = choicesFrom(effectiveOptions({ on, tagParts }).on);
  const where = useAnnotateWhere();
  const { scope: picked, chosen } = useAnnotateScope();
  const scope = effectiveScope(picked, where);
  const sheets = useProjectStore((s) => s.sheets);
  // The drawings ticked are remembered while the panel is open, and let go of with it.
  useEffect(() => resetScope, []);
  const views = targetViews(choices, scopeViewIds(scope, where, chosen, sheets)).length;
  // Read again when a model loads or goes: with none, no view can be drawn to annotate.
  useViewerStore((s) => s.models);
  const noModel = missingModel(views);
  return (
    <aside aria-label={t('wall.annotate.title')} className={frame}>
      <header className="flex items-center gap-2 px-4 pb-2 pt-4">
        <p className="m-0 min-w-0 flex-1 truncate text-base text-white">{t('wall.annotate.title')}</p>
        <button type="button" aria-label={t('wall.add.close')} onClick={closeFrontPanel} className="rounded p-1 text-sky-200 hover:bg-sky-400/20"><X className="size-4" /></button>
      </header>
      <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-4 pb-6 text-sm">
        <p className="m-0 text-xs text-sky-200">{t('wall.annotate.hint')}</p>
        <fieldset className="m-0 flex flex-col gap-1.5 border-0 p-0" disabled={running !== null}>
          {CHOICES.map(({ command, label }) => (
            <div key={command} className="flex flex-col gap-1">
              <label className="flex items-center gap-2 text-sm text-white">
                <input type="checkbox" checked={on[command]} onChange={(e) => switchCommand(command, e.target.checked)} />
                <span>{t(label)}</span>
              </label>
              {command === 'tagall' ? TAG_PARTS.map(({ part, label: partLabel }) => (
                <label key={part} className="ml-6 flex items-center gap-2 text-xs text-sky-100">
                  <input type="checkbox" checked={tagParts[part]} disabled={!on.tagall} onChange={(e) => switchTagPart(part, e.target.checked)} />
                  <span>{t(partLabel)}</span>
                </label>
              )) : null}
            </div>
          ))}
        </fieldset>
        <AnnotateScopeChoice disabled={running !== null} />
        <label className={`flex items-center gap-2 text-sm ${scope === 'set' ? 'text-white' : 'text-sky-200/50'}`}>
          <input type="checkbox" checked={register && scope === 'set'} disabled={running !== null || scope !== 'set'} onChange={(e) => switchRegister(e.target.checked)} />
          <span className="min-w-0">{t('wall.annotateRegister.add')}</span>
        </label>
        {!hasChoices(choices) ? <p className="m-0 text-xs text-amber-300">{t('wall.annotate.nothingChosen')}</p> : views === 0 ? <p className="m-0 text-xs text-amber-300">{t(scope === 'chosen' ? 'wall.annotateScope.noneChosen' : 'wall.annotate.noViews')}</p> : noModel ? <p className="m-0 text-xs text-amber-300">{t('wall.annotateRun.noModel')}</p> : null}
        {hasChoices(choices) && views > 0 ? <p className="m-0 text-xs text-sky-200" data-testid="annotate-count">{t('wall.annotateScope.count', { count: views })}</p> : null}
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className="min-w-0 rounded-md bg-sky-600 px-3 py-1.5 text-sm text-white hover:bg-sky-500 disabled:opacity-50" disabled={running !== null || views === 0 || noModel} onClick={() => void runAnnotateSet()}>{t(RUN_LABEL[scope])}</button>
          {running ? <button type="button" className={WALL_PILL} onClick={stopAnnotateSet}>{t('wall.annotate.stop')}</button> : null}
        </div>
        <section aria-label={t('wall.annotate.presets')} className="flex flex-col gap-1.5 border-t border-sky-300/20 pt-3" data-testid="annotate-presets">
          <p className="m-0 text-xs text-sky-200">{t('wall.annotate.presets')}</p>
          {presets.map((p) => (
            <div key={p.id} className="flex items-center gap-2">
              <button type="button" className={WALL_PILL} disabled={running !== null} onClick={() => void applyAnnotationPreset(p.id)}>{t('wall.annotate.presetApply', { name: p.name })}</button>
              <button type="button" aria-label={t('wall.annotate.presetDelete', { name: p.name })} onClick={() => deleteAnnotationPreset(p.id)} className="rounded p-1 text-sky-200 hover:bg-sky-400/20"><X className="size-3" /></button>
            </div>
          ))}
          <div className="flex items-center gap-2">
            <input type="text" value={name} onChange={(e) => setName(e.target.value)} aria-label={t('wall.annotate.presetName')} placeholder={t('wall.annotate.presetName')} className="min-w-0 flex-1 rounded border border-sky-300/30 bg-transparent px-2 py-1 text-xs text-white" />
            <button type="button" className={WALL_PILL} disabled={name.trim() === '' || !hasChoices(choices)} onClick={() => { if (saveAnnotationPreset(name, { on, tagParts })) setName(''); }}>{t('wall.annotate.presetSave')}</button>
          </div>
        </section>
        <LabelPresets />
        {running ? (
          <output className="m-0 block text-xs text-sky-200" data-testid="annotate-progress">
            {t('wall.annotate.progress', { done: Math.min(running.done + 1, running.total), total: running.total, name: running.viewName })}
            {running.waiting ? <span className="mt-1 block text-sky-100/80">{t('wall.annotateWait.making', { name: running.viewName })}</span> : null}
          </output>
        ) : null}
        {problem?.kind === 'failed' ? <AnnotateProblem problem={problem} /> : null}
        {summary ? <AnnotateSummary summary={summary} /> : null}
      </div>
    </aside>
  );
}

export function AnnotateSet() {
  const { t } = useTranslation();
  // One of the Wall's panels: opening it closes the others, and Esc closes it (#296).
  const open = useWallNav((s) => s.panel === 'annotate');
  return (
    <>
      <button type="button" aria-pressed={open} className={HEADER_PILL} onClick={() => setPanel(open ? null : 'annotate')}>{t('wall.annotate.open')}</button>
      {open ? <AnnotatePanel /> : null}
    </>
  );
}
