/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The drafting command line (a field that is one line for a command and grows for a text: Shift+Enter breaks a line, #673): the last few history lines, the running
 * command's prompt, and an input for command names, coordinates
 * (`x,y`, `@dx,dy`, `@d<angle`), distances, values and keywords.
 */

import { forwardRef } from 'react';
import { useTranslation } from '@/i18n';
import { inputTypeOf, onTypedText } from '@/drafting/unit-superscript';
import { endCommand, submitCommandLine, useDraftingSession } from '@/drafting/session';

export interface CommandLineProps {
  value: string;
  onChange: (value: string) => void;
  onSubmit: () => void;
  onEscape: () => void;
}

/** The prompts that ask for the words of a text, which may run to several lines. */
export const TEXT_PROMPTS: readonly string[] = ['textLines.prompt', 'tbparams.text.prompt'];
/**
 * Steps answered by typing one line (AXIS's next label, its bubble size, the known distance an underlay is scaled to): the command
 * line shows for them with AutoCAD mode off too. Without it the underlay's distance had no field: typed keys went nowhere, and
 * Enter ended the tool unscaled.
 */
export const ANSWER_PROMPTS: readonly string[] = ['drafting.prompt.axisLabel', 'drafting.prompt.axisSize', 'drafting.prompt.underlayDistance'];
const MAX_ROWS = 5;

export const CommandLine = forwardRef<HTMLTextAreaElement, CommandLineProps>(function CommandLine({ value, onChange, onSubmit, onEscape }, ref) {
  const { t } = useTranslation();
  const history = useDraftingSession((s) => s.history);
  const prompt = useDraftingSession((s) => s.prompt);
  const running = useDraftingSession((s) => s.commandId !== null);
  const recent = history.slice(-3);
  const multiline = prompt !== null && TEXT_PROMPTS.includes(prompt.key);
  const promptText = prompt ? t(prompt.key, prompt.params) : t('drafting.prompt.idle');
  return (
    <div className="shrink-0 min-w-0 overflow-hidden border-t border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 font-mono text-xs">
      {/* Fixed height: a growing history would resize the drawing (which re-centres) under the cursor. */}
      <div className="h-12 overflow-hidden px-3 pt-1 text-zinc-500 dark:text-zinc-400" aria-live="polite">
        {recent.map((line, i) => (
          <div key={i} className="truncate">
            {line.typed !== undefined ? `> ${line.typed}` : t(line.key, line.params)}
          </div>
        ))}
      </div>
      {prompt?.choices?.length ? (
        <fieldset className="m-0 flex min-w-0 flex-wrap gap-1 border-0 px-3 pb-1" aria-label={promptText}>
          {prompt.choices.map((c) => (
            <button
              key={c.value}
              aria-pressed={c.chosen}
              type="button"
              className={`rounded border px-1.5 py-0.5 hover:bg-zinc-200 dark:hover:bg-zinc-800 ${c.chosen ? 'border-blue-600 bg-blue-50 text-blue-800 dark:border-blue-400 dark:bg-blue-950 dark:text-blue-200' : 'border-zinc-300 dark:border-zinc-700 text-zinc-800 dark:text-zinc-200'}`}
              onClick={() => submitCommandLine(c.value, null)}
            >
              {c.value}{c.count !== undefined && <> <span className="text-zinc-500 dark:text-zinc-400">{c.count}</span></>}
            </button>
          ))}
        </fieldset>
      ) : null}
      <label className="flex items-center gap-2 px-3 py-1.5">
        {/* A long prompt truncates (whole in its tooltip): it must never widen the drawing above. */}
        <span className="min-w-0 truncate text-zinc-800 dark:text-zinc-200" title={promptText}>{promptText}</span>
        <textarea
          ref={ref}
          data-command-line=""
          aria-label={t('drafting.commandLine')}
          className="min-w-32 flex-1 resize-none bg-transparent outline-none text-zinc-900 dark:text-zinc-100"
          rows={multiline ? Math.min(value.split('\n').length, MAX_ROWS) : 1}
          value={value}
          spellCheck={false}
          autoComplete="off"
          // A typed command is one line: a pasted break is a space. A text keeps its breaks, and "25 m2" in it becomes "25 m²" (#674).
          onChange={(e) => (multiline ? onTypedText(e.target, inputTypeOf(e), value, onChange) : onChange(e.target.value.replace(/\r?\n/g, ' ')))}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && e.shiftKey && multiline) return; // a new line in the text
            if (e.key === 'Enter') {
              e.preventDefault();
              onSubmit();
            } else if (e.key === 'Escape') {
              e.preventDefault();
              onEscape();
            } else if (e.key === ' ' && value.trim() === '') {
              // Space on an empty line repeats / confirms, as in CAD.
              e.preventDefault();
              onSubmit();
            }
          }}
        />
        {/* Esc and Enter end a command; this button is for a keyboard without them (#166). */}
        {running ? <button type="button" className="shrink-0 rounded border border-zinc-300 dark:border-zinc-700 px-1.5 py-0.5 text-zinc-800 dark:text-zinc-200 hover:bg-zinc-200 dark:hover:bg-zinc-800" onClick={endCommand}>{t('drafting.done')}</button> : null}
      </label>
    </div>
  );
});
