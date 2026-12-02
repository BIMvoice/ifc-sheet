/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The palette's rows for the Wall: its actions on a stepped-in sheet (the rows
 * of the keymap, run through the same bus as the keys, with the key written
 * beside them) and, on IfcSheet's own face, the project's sheets by number and
 * name, its schedules and its title block (#923). Choosing a sheet steps into it; the schedules and the title block
 * open the same panels as the top bar.
 */

import { AlignCenterHorizontal, AlignCenterVertical, AlignEndHorizontal, AlignEndVertical, AlignHorizontalSpaceBetween, AlignStartHorizontal, AlignStartVertical, AlignVerticalSpaceBetween, ArrowLeft, ClipboardList, Download, Eye, FileText, History, Maximize, MessageSquare, PencilRuler, Plus, Printer, Repeat, StepBack, StepForward } from 'lucide-react';
import { isDocsEdition } from '@/edition';
import { resolveEnglish } from '@/i18n/registry';
import { WALL_KEY_COMMANDS, type WallKeyId } from '@/lib/commands/wall-key-commands';
import type { ProjectSheet } from '@/project/types';
import { useDraftingSession } from '@/drafting/session';
import { repeatLastTool } from './wall/repeat-tool';
import { availableWallCommands, runWallCommand } from './wall/wall-key-bus';
import { setPanel, stepInto } from './wall/wall-nav';
import type { Command } from './commandPaletteSearch';

const ICONS: Record<WallKeyId, Command['icon']> = {
  'wall.tool.dimaligned': PencilRuler, 'wall.tool.tag': PencilRuler, 'wall.tool.leader': PencilRuler,
  'wall.tool.level': PencilRuler, 'wall.tool.sectionline': PencilRuler, 'wall.tool.symbol': PencilRuler,
  'wall.draw.line': PencilRuler, 'wall.draw.polyline': PencilRuler, 'wall.draw.rectangle': PencilRuler, 'wall.draw.circle': PencilRuler,
  'wall.draw.text': PencilRuler, 'wall.draw.hatch': PencilRuler, 'wall.draw.revcloud': PencilRuler, 'wall.draw.pen': PencilRuler, 'wall.draw.ptext': PencilRuler,
  'wall.draw.trim': PencilRuler, 'wall.draw.extend': PencilRuler, 'wall.draw.fillet': PencilRuler, 'wall.draw.offset': PencilRuler, 'wall.draw.chamfer': PencilRuler, 'wall.draw.hideline': PencilRuler,
  'wall.addDrawing': Plus, 'wall.fit': Maximize, 'wall.print': Printer, 'wall.prevSheet': StepBack, 'wall.nextSheet': StepForward,
  'wall.back': ArrowLeft, 'wall.leaveEdit': ArrowLeft, 'wall.comment': MessageSquare, 'wall.paper': FileText, 'wall.titleBlock': FileText,
  'wall.revisions': History, 'wall.printPreview': Eye, 'wall.exportDxf': Download,
  'wall.align.left': AlignStartVertical, 'wall.align.right': AlignEndVertical, 'wall.align.top': AlignStartHorizontal, 'wall.align.bottom': AlignEndHorizontal,
  'wall.align.centreH': AlignCenterHorizontal, 'wall.align.centreV': AlignCenterVertical, 'wall.distribute.across': AlignHorizontalSpaceBetween, 'wall.distribute.down': AlignVerticalSpaceBetween,
};

export function buildWallCommands(sheets: readonly ProjectSheet[], open: (sheetId: string) => void = stepInto): Command[] {
  const on = new Set(availableWallCommands());
  const actions = WALL_KEY_COMMANDS.filter((c) => on.has(c.id)).map((c): Command => ({
    id: `wall:${c.id}`, label: resolveEnglish(c.labelKey), labelKey: c.labelKey,
    runtimeSource: 'wall-action', keywords: 'wall sheet', category: 'Wall', icon: ICONS[c.id], shortcut: c.id,
    action: () => { runWallCommand(c.id); },
  }));
  const rows = isDocsEdition() ? sheets.map((s): Command => ({
    id: `sheet:${s.id}`, label: `${s.number} ${s.name}`, runtimeSource: 'sheet', keywords: 'sheet drawing open',
    category: 'Sheets', icon: FileText, action: () => open(s.id),
  })) : [];
  const panels = isDocsEdition() && sheets.length > 0 ? ([
    ['schedules', 'wall.group.schedules', 'schedule table list', ClipboardList],
    ['title-block', 'wall.tb.title', 'title block cartouche layout dxf svg', FileText],
  ] as const).map(([panel, labelKey, keywords, icon]): Command => ({
    id: `wall-panel:${panel}`, label: resolveEnglish(labelKey), labelKey,
    runtimeSource: 'wall-action', keywords, category: 'Wall', icon, action: () => setPanel(panel),
  })) : [];
  // "Repeat last tool" (#983): offered when a drawing is in front and a tool has run, with the key written beside it.
  const { viewId, lastToolId } = useDraftingSession.getState();
  const repeat: Command[] = viewId !== null && lastToolId ? [{
    id: 'wall:drafting.repeat', label: resolveEnglish('commands.drafting.repeat'), labelKey: 'commands.drafting.repeat',
    runtimeSource: 'wall-action', keywords: 'wall sheet repeat again last tool', category: 'Wall', icon: Repeat, shortcut: 'drafting.repeat',
    action: () => { repeatLastTool(); },
  }] : [];
  return [...rows, ...panels, ...repeat, ...actions];
}
