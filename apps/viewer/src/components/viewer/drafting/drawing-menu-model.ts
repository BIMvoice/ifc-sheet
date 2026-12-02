/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The right-click menu of a drawing (#983) as plain data: what it offers now, in order, and what a
 * right click does while a tool runs. No React here, so the menu, its tests and any other caller
 * read the same rows. Every action is one the drawing already has (a typed command, a key, the
 * ModifyBar button), never a second way of doing it.
 */

import type { TranslationKey } from '@/i18n';
import { cancelCommand, endCommand, pressEnter, runningCommand, startDraftCommand, useDraftingSession } from '@/drafting/session';
import { draftCommandById } from '@/drafting/commands/registry';
import { isGeometry } from '@/drafting/types';
import { removeMarkedWitnessPoint } from '@/drafting/witness-point';
import { useProjectStore } from '@/project/project-store';
import { fillLoopsOf } from '@bimvoice/ifcsheet';
import { redoEarliest, undoLatest } from '@/project/unified-undo';
import { useRightClickPref } from '@/drafting/right-click-pref';
import { repeatLastTool } from '../wall/repeat-tool';
import { DRAW_TOOLS, WALL_TOOLS } from '../wall/wall-actions';

export interface MenuRow {
  id: string;
  labelKey: TranslationKey;
  /** The tool a "Repeat" row names, as a catalogue key; a command's own name (upper case) is shown capitalised. */
  tool?: { key: TranslationKey; capitalise: boolean };
  disabled?: boolean;
  /** A rule above this row. */
  separatorBefore?: boolean;
  run: () => void;
}

/** Whether a tool, or the object selection it waits for, is running. */
export function toolRunning(): boolean {
  const { commandId, selecting } = useDraftingSession.getState();
  return commandId !== null || selecting || runningCommand() !== null;
}

/** The name a person knows the tool by: the rail's label where there is one, else the command's own name. */
export function toolName(commandId: string): { key: TranslationKey; capitalise: boolean } | null {
  const rail = [...WALL_TOOLS, ...DRAW_TOOLS].find((x) => x.command === commandId);
  if (rail) return { key: rail.labelKey, capitalise: false };
  const def = draftCommandById(commandId);
  return def ? { key: def.labelKey, capitalise: true } : null;
}

/** Erase what is selected, as the Delete key does: a picked witness point of a dimension chain goes alone. */
export function eraseSelection(): void {
  const { selection, commandId } = useDraftingSession.getState();
  if (selection.size === 0 || commandId) return;
  if (removeMarkedWitnessPoint(selection)) return;
  startDraftCommand('erase');
  pressEnter();
}

const SELECTION_ROWS = [
  { id: 'copy', labelKey: 'drafting.sel.copy' },
  { id: 'move', labelKey: 'drafting.sel.move' },
  { id: 'rotate', labelKey: 'drafting.sel.rotate' },
] as const;

const ORDER_ROWS = [
  { id: 'join', labelKey: 'drafting.sel.join' },
  { id: 'bringtofront', labelKey: 'drafting.sel.front' },
  { id: 'sendtoback', labelKey: 'drafting.sel.back' },
  { id: 'selectsimilar', labelKey: 'drafting.sel.similar' },
] as const;

/** The rows the menu offers now. While a tool runs: only how to end it. Idle: Repeat, what the selection can do, then undo and redo. */
export function drawingMenuRows(): readonly MenuRow[] {
  if (toolRunning()) {
    return [
      { id: 'finish', labelKey: 'drafting.menu.finish', run: () => endCommand() },
      { id: 'cancel', labelKey: 'drafting.menu.cancel', run: () => cancelCommand() },
    ];
  }
  const { lastToolId, selection } = useDraftingSession.getState();
  const tool = lastToolId ? toolName(lastToolId) : null;
  const rows: MenuRow[] = [
    tool
      ? { id: 'repeat', labelKey: 'drafting.menu.repeat', tool, run: repeatLastTool }
      : { id: 'repeat', labelKey: 'drafting.menu.repeatNone', disabled: true, run: () => {} },
  ];
  if (selection.size > 0) {
    const chosen = useProjectStore.getState().drafts.filter((d) => selection.has(d.id));
    const start = (id: string, args?: string) => () => { startDraftCommand(id, args); };
    SELECTION_ROWS.forEach((r, i) => rows.push({ ...r, separatorBefore: i === 0, run: start(r.id) }));
    rows.push({ id: 'flipH', labelKey: 'drafting.sel.flipH', run: start('flip', 'h') });
    rows.push({ id: 'flipV', labelKey: 'drafting.sel.flipV', run: start('flip', 'v') });
    for (const r of ORDER_ROWS) rows.push({ ...r, run: start(r.id) });
    if (chosen.length === 1) rows.push({ id: 'matchprop', labelKey: 'drafting.sel.match', run: start('matchprop') });
    if (chosen.some((e) => isGeometry(e.shape) && fillLoopsOf(e.shape))) rows.push({ id: 'fill', labelKey: 'drafting.sel.fill', run: start('fill') });
    rows.push({ id: 'delete', labelKey: 'drafting.menu.delete', run: eraseSelection });
  }
  rows.push({ id: 'undo', labelKey: 'drafting.undo', separatorBefore: true, run: undoLatest });
  rows.push({ id: 'redo', labelKey: 'drafting.redo', run: redoEarliest });
  return rows;
}

/** What a right click on the drawing does: finish a running tool as Enter does (placing no point), or open the menu. */
export function rightClickAction(): 'finish' | 'menu' {
  return toolRunning() && useRightClickPref.getState().mode === 'finish' ? 'finish' : 'menu';
}

/** The finish a right click gives a running tool: Done, which ends it with what is drawn and stops a chaining tool starting again. */
export function finishTool(): void {
  endCommand();
}
