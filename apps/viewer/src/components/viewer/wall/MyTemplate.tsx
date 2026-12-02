/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * "My template" (#987): one template that holds how the open project's set is made and the office's library, settings
 * and drafting defaults. Saved from the project drawer, updated from the open project after saying what that changes,
 * used for new projects while its switch is on (also on the start page), and sent to a colleague as one `.bvset` file.
 */

import { useState } from 'react';
import { SET_TEMPLATE_FILE_SUFFIX, serializeSetTemplate, type SetTemplate } from '@bimvoice/ifcsheet';
import { useTranslation, type TranslationKey } from '@/i18n';
import { downloadFile, sanitizeFilename } from '@/lib/export/download';
import { useDraftingSession } from '@/drafting/session';
import { useProjectStore } from '@/project/project-store';
import { captureProjectTemplate } from '@/set-template/capture';
import { templateChanges, type TemplateChange } from '@/set-template/changes';
import { saveMine, startNewFromMine, useMine } from '@/set-template/mine';
import { useSetTemplates } from '@/set-template/store';
import { libraryAction } from './library-style';

const FIELD = 'rounded border border-sky-300/40 bg-[#061a36] px-1.5 py-1 text-xs text-white';
const NAMES_SHOWN = 5;

const templateFileName = (name: string): string => `${sanitizeFilename(name, { fallback: 'set-template' })}${SET_TEMPLATE_FILE_SUFFIX}`;

/** The template that is mine, as it is kept now; null when there is none. */
function useMyTemplate(): { template: SetTemplate; on: boolean } | null {
  const mine = useMine((s) => s.mine);
  const kept = useSetTemplates((s) => s.kept);
  const template = mine && kept.find((k) => k.template.name === mine.name)?.template;
  return mine && template ? { template, on: mine.on } : null;
}

/** The parts that are one thing: what is inside them has no names of its own worth reading. */
const WHOLE_PARTS: readonly TemplateChange['part'][] = ['annotations', 'numbering', 'titleBlock', 'tagFields', 'graphicStandard'];

function Changes({ changes }: { changes: readonly TemplateChange[] }) {
  const { t } = useTranslation();
  const nameOf = (part: TemplateChange['part'], n: string): string => (part === 'settings' ? t(`officeTemplate.field.${n}` as TranslationKey) : part === 'drafting' ? t(`officeTemplate.draft.${n}` as TranslationKey) : n);
  const words = (c: TemplateChange): string => {
    if (WHOLE_PARTS.includes(c.part)) return t('officeTemplate.update.different');
    return (['added', 'removed', 'changed'] as const).flatMap((what) => (c[what].length === 0 ? [] : [
      t(`officeTemplate.update.${what}`, { count: c[what].length, names: c[what].slice(0, NAMES_SHOWN).map((n) => nameOf(c.part, n)).join(', ') + (c[what].length > NAMES_SHOWN ? ', …' : '') }),
    ])).join('; ');
  };
  return (
    <ul className="m-0 mt-2 list-none space-y-1 p-0 text-xs text-sky-200" data-testid="my-template-changes">
      {changes.length === 0 ? <li>{t('officeTemplate.update.none')}</li> : changes.map((c) => (
        <li key={c.part}>
          <span className="font-medium text-white">{t((c.part.startsWith('kind.') ? `library.${c.part}` : `officeTemplate.part.${c.part}`) as TranslationKey)}</span>
          {': '}
          {words(c)}
        </li>
      ))}
    </ul>
  );
}

/** Update my template from the open project: what that changes, then the go. */
function Update({ old, onDone }: { old: SetTemplate; onDone: (kept: boolean) => void }) {
  const { t } = useTranslation();
  const [rules, setRules] = useState(true);
  const captured = captureProjectTemplate(old.name);
  // Without the rules, a small project updates the office's styles and does not take away the sheets of a larger set.
  const next: SetTemplate = rules ? captured : { ...captured, sheets: old.sheets, schedules: old.schedules, annotations: old.annotations };
  const changes = templateChanges(old, next);
  return (
    <div className="mt-2 rounded border border-sky-300/20 p-2">
      <label className="flex items-center gap-2 text-xs text-sky-100">
        <input type="checkbox" checked={rules} onChange={(e) => setRules(e.target.checked)} />
        {t('officeTemplate.update.rules')}
      </label>
      <Changes changes={changes} />
      <button type="button" disabled={changes.length === 0} className={`${libraryAction} mt-2 border-cyan-400/60 text-cyan-300 disabled:opacity-40`} onClick={() => onDone(saveMine(next))}>{t('officeTemplate.update.go', { name: old.name })}</button>
    </div>
  );
}

/** The switch: new projects start from my template. */
function UseForNew({ label, on }: { label: string; on: boolean }) {
  return (
    <label className="flex items-center gap-2 text-xs text-sky-100">
      <input type="checkbox" role="switch" aria-checked={on} checked={on} onChange={(e) => startNewFromMine(e.target.checked)} />
      {label}
    </label>
  );
}

/** In the project drawer: save the open project as my template, use it for new projects, update it, send it. */
export function MyTemplatePanel() {
  const { t } = useTranslation();
  // The panel reads the project and the session when it draws, so it follows both.
  const projectName = useProjectStore().name;
  useDraftingSession((s) => s.revision);
  const mine = useMyTemplate();
  const [name, setName] = useState(mine?.template.name ?? projectName);
  const [updating, setUpdating] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const template = captureProjectTemplate(name.trim() || projectName);
  const slots = template.sheets.reduce((n, s) => n + s.slots.length, 0);
  const commands = [...new Set(Object.values(template.annotations).flat())].map((c) => c.toUpperCase());
  const file = templateFileName(template.name);
  const said = (kept: boolean, words: string): void => setDone(kept ? words : t('officeTemplate.notKept'));
  return (
    <section aria-label={t('officeTemplate.title')} className="mt-2 max-h-[50vh] overflow-y-auto rounded-lg border border-sky-300/20 bg-[#061a36]/60 p-3">
      <p className="m-0 text-xs text-sky-200">{t('officeTemplate.hint')}</p>
      {mine ? (
        <div className="mt-3 space-y-2 border-b border-sky-300/20 pb-3">
          <p className="m-0 text-sm text-white">{t('officeTemplate.current', { name: mine.template.name })}</p>
          <UseForNew label={t('officeTemplate.useForNew')} on={mine.on} />
          <button type="button" aria-expanded={updating} className={libraryAction} onClick={() => { setUpdating(!updating); setDone(null); }}>{t('officeTemplate.update')}</button>
          {updating ? <Update old={mine.template} onDone={(kept) => { setUpdating(false); said(kept, t('officeTemplate.updated', { name: mine.template.name })); }} /> : null}
        </div>
      ) : null}
      <label className="mt-2 flex items-center gap-2 text-xs text-sky-200">
        <span>{t('wall.setTemplate.name')}</span>
        <input className={`${FIELD} min-w-0 flex-1`} value={name} onChange={(e) => { setName(e.target.value); setDone(null); }} />
      </label>
      <p className={`m-0 mt-2 text-xs ${slots === 0 ? 'text-amber-300' : 'text-white'}`} data-testid="set-template-summary">
        {slots === 0 ? t('officeTemplate.noRules') : t('wall.setTemplate.summary', { sheets: template.sheets.length + template.schedules.length, slots, schedules: template.schedules.length })}
      </p>
      {commands.length > 0 ? <p className="m-0 mt-1 text-xs text-sky-200">{t('wall.setTemplate.annotations', { commands: commands.join(', ') })}</p> : null}
      <div className="mt-3 flex flex-wrap gap-1.5">
        {/* A template that is mine already is changed by Update, which says what changes first. */}
        <button type="button" disabled={mine?.template.name === template.name} className={`${libraryAction} border-cyan-400/60 text-cyan-300 disabled:opacity-40`} onClick={() => said(saveMine(template), t('officeTemplate.saved', { name: template.name }))}>
          {t('officeTemplate.save')}
        </button>
        <button type="button" className={libraryAction} onClick={() => { downloadFile(serializeSetTemplate(template), file, 'application/json'); setDone(t('wall.setTemplate.saved', { file })); }}>
          {t('wall.setTemplate.download', { file })}
        </button>
      </div>
      {done ? <output className="mt-2 block text-xs text-sky-200">{done}</output> : null}
    </section>
  );
}

/** On the start page: new projects start from my template, with the switch to turn that off. Nothing while no template is mine. */
export function MyTemplateStart() {
  const { t } = useTranslation();
  const mine = useMyTemplate();
  return mine ? <div className="mt-4" data-testid="my-template-start"><UseForNew label={t('officeTemplate.startFrom', { name: mine.template.name })} on={mine.on} /></div> : null;
}
