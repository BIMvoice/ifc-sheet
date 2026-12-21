/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * What the running tool wants next, in one sentence under the drawing, with its
 * choices as buttons and Done and Cancel next to it (Done keeps what is drawn, Cancel drops it, as Enter and Esc). This is the drawing's answer to the
 * AutoCAD command line while AutoCAD mode is off (#168): no history, no typed
 * field. It shows only while a tool runs.
 */

import { forwardRef } from 'react';
import { useTranslation } from '@/i18n';
import { usePlainT } from '@/lib/commands/plain-texts';
import { useAutocadMode } from '@/lib/commands/autocad-mode';
import { ANSWER_PROMPTS, CommandLine, TEXT_PROMPTS, type CommandLineProps } from './CommandLine';
import { useToolNotes } from './useToolNotes';
import { cancelByUser, endCommand, submitCommandLine, useDraftingSession } from '@/drafting/session';

const BUTTON = 'shrink-0 rounded border border-zinc-300 dark:border-zinc-700 px-1.5 py-0.5 text-zinc-800 dark:text-zinc-200 hover:bg-zinc-200 dark:hover:bg-zinc-800';
/** A choice already in effect (a pen's weight while LINESTYLE runs). */
const CHOSEN = 'border-blue-600 bg-blue-50 text-blue-800 dark:border-blue-400 dark:bg-blue-950 dark:text-blue-200';

export function ToolPrompt() {
  const { t } = useTranslation();
  const plain = usePlainT();
  const prompt = useDraftingSession((s) => s.prompt);
  const running = useDraftingSession((s) => s.commandId !== null);
  if (!running) return null;
  const text = prompt ? plain(prompt.key, prompt.params) : '';
  return (
    <div data-tool-prompt="" className="flex shrink-0 min-w-0 flex-wrap items-center gap-2 overflow-hidden border-t border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 px-3 py-1.5 text-sm text-zinc-800 dark:text-zinc-200">
      {/* With choices to click, the sentence takes its own line: squeezed beside nine buttons it was cut to its first words. */}
      <output aria-live="polite" className={`min-w-0 truncate ${prompt?.choices?.length || prompt?.colour ? 'basis-full' : 'flex-1'}`} title={text}>{text}</output>
      {prompt?.choices?.map((c) => (
        <button key={c.value} type="button" aria-pressed={c.chosen} className={c.chosen ? `${BUTTON} ${CHOSEN}` : BUTTON} onClick={() => submitCommandLine(c.value, null)}>
          {c.labelKey ? t(c.labelKey) : c.value}{c.count !== undefined && <> <span className="text-zinc-500 dark:text-zinc-400">{c.count}</span></>}
        </button>
      ))}
      {prompt?.colour ? (
        // Submitted as the typed `#rrggbb` would be, so the field and the command line cannot differ.
        <label className={`${BUTTON} flex items-center gap-1.5 ${prompt.colour.value ? CHOSEN : ''}`}>
          {t(prompt.colour.labelKey)}
          <input type="color" className="h-4 w-6 cursor-pointer border-0 bg-transparent p-0" value={prompt.colour.value ?? '#000000'} onChange={(e) => submitCommandLine(e.target.value, null)} />
        </label>
      ) : null}
      <button type="button" className={BUTTON} onClick={endCommand}>{t('drafting.done')}</button>
      <button type="button" className={BUTTON} onClick={cancelByUser}>{t('drafting.cancelTool')}</button>
    </div>
  );
}

/**
 * The bottom of the drawing. The AutoCAD command line shows with AutoCAD mode on, or while a text is being typed (there is no other field for it yet);
 * otherwise the running tool's next step shows as one sentence with Done (#168).
 */
export const DraftingPrompt = forwardRef<HTMLTextAreaElement, CommandLineProps>(function DraftingPrompt(props, ref) {
  const autocad = useAutocadMode((s) => s.on);
  const typingText = useDraftingSession((s) => s.prompt !== null && (TEXT_PROMPTS.includes(s.prompt.key) || ANSWER_PROMPTS.includes(s.prompt.key)));
  const commandLine = autocad || typingText;
  // Without the command line, what a command says shows as a toast (useToolNotes).
  useToolNotes(!commandLine);
  return commandLine ? <CommandLine ref={ref} {...props} /> : <ToolPrompt />;
});
