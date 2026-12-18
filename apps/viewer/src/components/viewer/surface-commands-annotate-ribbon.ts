/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Annotations tab commands (phase 4d): text, leaders, dimensions, level
 * marks, grid axes, hatches, and loading `.pat` hatch patterns into the project. Each
 * runs the drafting command the command line does, on the drawing tab in
 * front.
 */

import { Paintbrush, PenLine, ScanSearch } from 'lucide-react';
import {
  AnnoAxis, AnnoDimAligned, AnnoDimAngular, AnnoDimLinear, AnnoDimRadius, AnnoHatch, AnnoLeader, AnnoLevel, AnnoLegend, AnnoLoadPattern, AnnoSymbol, AnnoSymbolMake, AnnoTag, AnnoText, DraftingStandards, DraftMirror,
} from '@/icons';
import { resolve } from '@/i18n/registry';
import { toast } from '@/components/ui/toast';
import { startOnDrawingInFront } from '@/drafting/drawing-in-front';
import { importHatchPatternFile } from '@/drafting/hatch-import';
import { openStandards } from '@/project/standards-dialog-store';
import { addLegend } from '@/legend/legend-actions';
import { activateDocumentTab } from '@/project/open-view';
import { useProjectStore } from '@/project/project-store';
import type { SurfaceCommandDefinition } from './surface-command-types';

const ribbonOnly = ['ribbon'] as const;
/** The tools the Wall's palette rows do not already list (`commandPaletteCommandsWall.ts`): found in the palette by plain words too, not only on the ribbon (UX principles, "Ask for what you want"). */
const paletteAndRibbon = ['palette', 'ribbon'] as const;
const always = (): boolean => true;

/** Starts the command on the drawing in front: a drawing tab, or a drawing of the sheet stepped into on the Wall (#842). */
function draft(id: string): () => void {
  return () => {
    if (!startOnDrawingInFront(id)) toast.info(resolve('drafting.needsView'));
  };
}

/** A new legend that lists what the item in front uses (a sheet and its views, or a view), else the whole project; it opens as a tab. */
function newLegend(): void {
  const s = useProjectStore.getState();
  const front = s.activeItemId;
  const scope = s.sheets.some((x) => x.id === front) ? { scope: 'sheet' as const, scopeId: front ?? undefined }
    : s.views.some((x) => x.id === front) ? { scope: 'view' as const, scopeId: front ?? undefined } : {};
  activateDocumentTab(addLegend(resolve('legend.newName'), scope));
}

export const RIBBON_ANNOTATE_SURFACE_COMMANDS = [
  { id: 'annotate:text', labelKey: 'drafting.tool.text', keywords: 'text note label', category: 'Tools', icon: AnnoText, surfaces: ribbonOnly, enabled: always, run: draft('text') },
  { id: 'annotate:standards', labelKey: 'standards.open', keywords: 'layers layer groups text style dimension style standards manager', category: 'Tools', icon: DraftingStandards, surfaces: paletteAndRibbon, enabled: always, run: () => openStandards('layers') },
  { id: 'annotate:tag', labelKey: 'drafting.tool.tag', keywords: 'tag label element mark door window number', category: 'Tools', icon: AnnoTag, surfaces: ribbonOnly, enabled: always, run: draft('tag') },
  { id: 'annotate:label', labelKey: 'drafting.tool.label', keywords: 'parametric label property pset quantity template automatic', category: 'Tools', icon: AnnoTag, surfaces: paletteAndRibbon, enabled: always, run: draft('label') },
  { id: 'annotate:label-all', labelKey: 'drafting.tool.labelAll', keywords: 'label all tag every element class parametric', category: 'Tools', icon: AnnoTag, surfaces: paletteAndRibbon, enabled: always, run: draft('labelall') },
  { id: 'annotate:leader', labelKey: 'drafting.tool.leader', keywords: 'leader arrow callout note', category: 'Tools', icon: AnnoLeader, surfaces: ribbonOnly, enabled: always, run: draft('leader') },
  { id: 'annotate:dim-aligned', labelKey: 'drafting.tool.dimAligned', keywords: 'dimension aligned measure', category: 'Tools', icon: AnnoDimAligned, surfaces: ribbonOnly, enabled: always, run: draft('dimaligned') },
  { id: 'annotate:dim-linear', labelKey: 'annotatePalette.dimLinear', ribbonLabelKey: 'drafting.tool.dimLinear', keywords: 'dimension linear horizontal vertical', category: 'Tools', icon: AnnoDimLinear, surfaces: paletteAndRibbon, enabled: always, run: draft('dimlinear') },
  { id: 'annotate:dim-radius', labelKey: 'annotatePalette.dimRadius', ribbonLabelKey: 'drafting.tool.dimRadius', keywords: 'dimension radius', category: 'Tools', icon: AnnoDimRadius, surfaces: paletteAndRibbon, enabled: always, run: draft('dimradius') },
  { id: 'annotate:dim-diameter', labelKey: 'annotatePalette.dimDiameter', ribbonLabelKey: 'drafting.tool.dimDiameter', keywords: 'dimension diameter', category: 'Tools', icon: AnnoDimRadius, surfaces: paletteAndRibbon, enabled: always, run: draft('dimdiameter') },
  { id: 'annotate:dim-angular', labelKey: 'annotatePalette.dimAngular', ribbonLabelKey: 'drafting.tool.dimAngular', keywords: 'dimension angle angular', category: 'Tools', icon: AnnoDimAngular, surfaces: paletteAndRibbon, enabled: always, run: draft('dimangular') },
  { id: 'annotate:level-align', labelKey: 'drafting.tool.levelAlign', keywords: 'align level marks line up stack section', category: 'Tools', icon: AnnoLevel, surfaces: paletteAndRibbon, enabled: always, run: draft('levelalign') },
  { id: 'annotate:level', labelKey: 'drafting.tool.level', keywords: 'level mark spot elevation cota', category: 'Tools', icon: AnnoLevel, surfaces: ribbonOnly, enabled: always, run: draft('level') },
  { id: 'annotate:axis', labelKey: 'drafting.tool.axis', keywords: 'axis axes grid gridline bubble ax', category: 'Tools', icon: AnnoAxis, surfaces: paletteAndRibbon, enabled: always, run: draft('axis') },
  { id: 'annotate:hatch', labelKey: 'drafting.tool.hatch', keywords: 'hatch fill pattern pat', category: 'Tools', icon: AnnoHatch, surfaces: ribbonOnly, enabled: always, run: draft('hatch') },
  { id: 'annotate:symbol', labelKey: 'drafting.tool.symbol', keywords: 'symbol block north arrow scale bar insert place', category: 'Tools', icon: AnnoSymbol, surfaces: ribbonOnly, enabled: always, run: draft('symbol') },
  { id: 'annotate:make-symbol', labelKey: 'drafting.tool.makeSymbol', keywords: 'symbol block make create selection', category: 'Tools', icon: AnnoSymbolMake, surfaces: paletteAndRibbon, enabled: always, run: draft('makesymbol') },
  { id: 'annotate:edit-symbol', labelKey: 'drafting.tool.explodeSymbol', keywords: 'symbol block edit explode redefine', category: 'Tools', icon: AnnoSymbolMake, surfaces: paletteAndRibbon, enabled: always, run: draft('explodesymbol') },
  // CEILTAG had no way in but its typed name (the Wall audit, 2026-12-17): one action on a reflected ceiling plan, so a palette row is all it needs.
  { id: 'annotate:ceiling-tags', labelKey: 'drafting.tool.ceilTag', keywords: 'ceiling height tag reflected ceiling plan rcp soffit', category: 'Tools', icon: AnnoTag, surfaces: ['palette'] as const, enabled: always, run: draft('ceiltag') },
  { id: 'annotate:line-pen', labelKey: 'lineStylePlain.palette', keywords: 'line style pen weight heavy light dashed hidden linestyle override', category: 'Tools', icon: PenLine, surfaces: ['palette'] as const, enabled: always, run: draft('linestyle') },
  // MIRROR about a line the person draws: in the IfcSheet edition nothing else starts it (the Design ribbon is the modelling edition's).
  { id: 'annotate:mirror', labelKey: 'drafting.tool.mirror', keywords: 'mirror reflect symmetry axis flip copy MI', category: 'Tools', icon: DraftMirror, surfaces: ['palette'] as const, enabled: always, run: draft('mirror') },
  { id: 'annotate:legend', labelKey: 'legend.new', keywords: 'legend key table materials hatches layers symbols', category: 'Tools', icon: AnnoLegend, surfaces: paletteAndRibbon, enabled: always, run: newLegend },
  // The palette's way to the two selection commands (#981, #982); typed SELECTSIMILAR / SIM and MATCHPROP / MA, and the bar under a selection.
  { id: 'annotate:select-similar', labelKey: 'drafting.tool.selectSimilar', keywords: 'select similar same kind layer style pattern tag text all like', category: 'Tools', icon: ScanSearch, surfaces: ['palette'] as const, enabled: always, run: draft('selectsimilar') },
  { id: 'annotate:match-properties', labelKey: 'drafting.tool.matchProp', keywords: 'match properties copy format painter layer colour style hatch pattern', category: 'Tools', icon: Paintbrush, surfaces: ['palette'] as const, enabled: always, run: draft('matchprop') },
  { id: 'annotate:load-pattern', labelKey: 'drafting.tool.loadPattern', keywords: 'load import hatch pattern pat file', category: 'Tools', icon: AnnoLoadPattern, surfaces: paletteAndRibbon, enabled: always, run: () => { void importHatchPatternFile(); } },
] as const satisfies readonly SurfaceCommandDefinition[];
