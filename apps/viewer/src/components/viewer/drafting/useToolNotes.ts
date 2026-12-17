/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * What a drafting command says ("Nothing to trim here", "Tagged 12 ceilings", "works on a reflected ceiling plan")
 * goes to the session's history, which only the AutoCAD command line shows. With AutoCAD mode off nothing showed it
 * (the Wall audit of 2026-12-17; UX principles, "Instant feedback"), so while the command line is hidden each new
 * line shows once as a toast. A toast does not resize the drawing under the cursor, as a growing line under it would.
 */

import { useEffect, useRef } from 'react';
import { useTranslation } from '@/i18n';
import { toast } from '@/components/ui/toast';
import { useDraftingSession, type HistoryLine } from '@/drafting/session';
import type { TranslationKey } from '@/i18n/en';
import { DRAFT_COMMANDS } from '@/drafting/commands/registry';

/**
 * Lines that need no toast: a command's own name, which the history echoes as it starts (the tool's prompt shows that it
 * runs), and a cancel, the person's own act, seen as the tool ending.
 */
const SILENT: ReadonlySet<TranslationKey> = new Set<TranslationKey>(['drafting.msg.cancelled', ...DRAFT_COMMANDS.map((c) => c.labelKey)]);

/** Lines already shown, so two drawings mounted at once do not show one line twice. */
const shown = new WeakSet<HistoryLine>();

/** Shows each new line of the drafting history as a toast while `enabled` (the command line is hidden). */
export function useToolNotes(enabled: boolean): void {
  const { t } = useTranslation();
  const tRef = useRef(t);
  tRef.current = t;
  useEffect(() => {
    if (!enabled) return undefined;
    return useDraftingSession.subscribe((state, prev) => {
      if (state.history === prev.history) return;
      const line = state.history.at(-1);
      if (!line || line === prev.history.at(-1) || shown.has(line)) return;
      shown.add(line);
      if (line.typed !== undefined || SILENT.has(line.key)) return;
      toast.info(tRef.current(line.key, line.params));
    });
  }, [enabled]);
}
