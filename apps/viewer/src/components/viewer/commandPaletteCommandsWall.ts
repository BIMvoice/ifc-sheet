/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The palette's rows for the Wall: its actions on a stepped-in sheet (the rows
 * of the keymap, run through the same bus as the keys, with the key written
 * beside them) and, on IfcSheet's own face, the project's sheets by number and
 * name, its schedules, its title block (#923) and the status on every sheet. Choosing a sheet steps into it; the panel rows
 * open the same panels as the top bar.
 */

import { AlignCenterHorizontal, AlignCenterVertical, AlignEndHorizontal, AlignEndVertical, AlignHorizontalSpaceBetween, AlignStartHorizontal, AlignStartVertical, AlignVerticalSpaceBetween, ArrowLeft, ClipboardList, Download, Eye, FileText, History, Maximize, MessageSquare, PencilRuler, Plus, Printer, Repeat, Stamp, StepBack, StepForward } from 'lucide-react';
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

/** The words a person may type for each action besides its label (UX principles, "Ask for what you want"): "cut" finds Trim, "measure" Dimension. */
const KEYWORDS: Record<WallKeyId, string> = {
  'wall.tool.dimaligned': 'measure dimension chain size length distance', 'wall.tool.tag': 'label tag mark door window number element',
  'wall.tool.leader': 'note text leader arrow callout', 'wall.tool.level': 'level mark elevation height spot cota',
  'wall.tool.sectionline': 'section cut line mark new section', 'wall.tool.symbol': 'symbol block north arrow insert place',
  'wall.draw.line': 'line draw straight', 'wall.draw.polyline': 'polyline zone outline boundary draw',
  'wall.draw.rectangle': 'rectangle box square frame', 'wall.draw.circle': 'circle round',
  'wall.draw.text': 'text words write type', 'wall.draw.hatch': 'hatch fill pattern zone colour',
  'wall.draw.revcloud': 'revision cloud change mark', 'wall.draw.pen': 'pen freehand sketch draw by hand',
  'wall.draw.ptext': 'parameter text field property value', 'wall.draw.trim': 'trim cut away shorten remove part',
  'wall.draw.extend': 'extend lengthen stretch longer', 'wall.draw.fillet': 'fillet round corner radius join',
  'wall.draw.offset': 'offset parallel copy distance', 'wall.draw.chamfer': 'chamfer bevel corner cut',
  'wall.draw.hideline': 'hide line erase model line remove', 'wall.addDrawing': 'add drawing view place on sheet',
  'wall.fit': 'fit zoom whole sheet extents', 'wall.print': 'print plot pdf save',
  'wall.prevSheet': 'previous sheet back page', 'wall.nextSheet': 'next sheet forward page',
  'wall.back': 'back all sheets leave', 'wall.leaveEdit': 'leave drawing back to sheet',
  'wall.comment': 'comment note review markup', 'wall.paper': 'paper size format a3 a1 orientation',
  'wall.titleBlock': 'title block cartouche', 'wall.revisions': 'revisions issue history',
  'wall.printPreview': 'print preview pdf check', 'wall.exportDxf': 'export dxf svg cad autocad',
  'wall.align.left': 'align left line up', 'wall.align.right': 'align right line up',
  'wall.align.top': 'align top line up', 'wall.align.bottom': 'align bottom line up',
  'wall.align.centreH': 'align centre center horizontal line up', 'wall.align.centreV': 'align centre center vertical line up',
  'wall.distribute.across': 'distribute space evenly across', 'wall.distribute.down': 'distribute space evenly down',
};

export function buildWallCommands(sheets: readonly ProjectSheet[], open: (sheetId: string) => void = stepInto): Command[] {
  const on = new Set(availableWallCommands());
  const actions = WALL_KEY_COMMANDS.filter((c) => on.has(c.id)).map((c): Command => ({
    id: `wall:${c.id}`, label: resolveEnglish(c.labelKey), labelKey: c.labelKey,
    runtimeSource: 'wall-action', keywords: `wall sheet ${KEYWORDS[c.id]}`, category: 'Wall', icon: ICONS[c.id], shortcut: c.id,
    action: () => { runWallCommand(c.id); },
  }));
  const rows = isDocsEdition() ? sheets.map((s): Command => ({
    id: `sheet:${s.id}`, label: `${s.number} ${s.name}`, runtimeSource: 'sheet', keywords: 'sheet drawing open',
    category: 'Sheets', icon: FileText, action: () => open(s.id),
  })) : [];
  const panels = isDocsEdition() && sheets.length > 0 ? ([
    ['schedules', 'wall.group.schedules', 'schedule table list', ClipboardList],
    ['issue', 'sheetStatus.label', 'status stamp issue preliminary draft information approval tender construction as built', Stamp],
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
