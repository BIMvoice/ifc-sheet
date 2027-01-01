/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import { feedbackEn } from '../catalogues/feedback.en';
import { keptWorkEn } from '../catalogues/kept-work.en';
import { federationFallbackEn } from '../catalogues/federation-fallback.en';
import { fillMaskEn } from '../catalogues/fill-mask.en';
import { filterGroupsEn } from '../catalogues/filter-groups.en';
import { filterOperatorsEn } from '../catalogues/filter-operators.en';
import { flowAssistantEn } from '../catalogues/flow-assistant.en';
import { flowPanelEn } from '../catalogues/flow-panel.en';
import { flowStartupEn } from '../catalogues/flow-startup.en';
import { ganttWorkCalendarEn } from '../catalogues/gantt-work-calendar.en';
import { geometryExportDialogsEn } from '../catalogues/geometry-export-dialogs.en';
import { georeferencingEn } from '../catalogues/georeferencing.en';
import { germanyEn } from '../catalogues/germany.en';
import { groupsEn } from '../catalogues/groups.en';
import { handoverEn } from '../catalogues/handover.en';
import { hatchAddEn } from '../catalogues/hatch-add.en';
import { hatchJoinedEn } from '../catalogues/hatch-joined.en';
import { hierarchyEn } from '../catalogues/hierarchy.en';
import { hostedPlaceEn } from '../catalogues/hosted-place.en';
import { idsPanelEn } from '../catalogues/ids-panel.en';
import { ifcsheetTourEn } from '../catalogues/ifcsheet-tour.en';
import { ifcsheetTourInviteEn } from '../catalogues/ifcsheet-tour-invite.en';
import { ionUploadEn } from '../catalogues/ion-upload.en';
import { issueChangesEn } from '../catalogues/issue-changes.en';
import { issueEn } from '../catalogues/issue.en';
import { issuePensEn } from '../catalogues/issue-pens.en';
import { issueProgressEn } from '../catalogues/issue-progress.en';
import { joineryEn } from '../catalogues/joinery.en';
import { keyboardShortcutsEn } from '../catalogues/keyboard-shortcuts.en';
import { landXmlEn } from '../catalogues/landxml.en';
import { loadPhaseEn } from '../catalogues/load-phase.en';
import { lineStyleEn } from '../catalogues/line-style.en';
import { lineStylePlainEn } from '../catalogues/line-style-plain.en';
import { lengthUnitsFootEn } from '../catalogues/length-units-foot.en';
import { layerDuplicateEn } from '../catalogues/layer-duplicate.en';
import { layersPanelEn } from '../catalogues/layers-panel.en';
import { lensPanelEn } from '../catalogues/lens-panel.en';
import { joineryCellEn } from '../catalogues/joinery-cell.en';
import { joineryBlockEn } from '../catalogues/joinery-block.en';
import { joineryHeadEn } from '../catalogues/joinery-head.en';
import { joineryReachEn } from '../catalogues/joinery-reach.en';
import { joinLinesEn } from '../catalogues/join-lines.en';
import { labelPresetsEn } from '../catalogues/labelpresets.en';
import { labelPresetsMatchEn } from '../catalogues/labelpresets-match.en';
import { labelAllTypeEn } from '../catalogues/label-all-type.en';
import { listScheduleEn } from '../catalogues/list-schedule.en';
import { listsEn } from '../catalogues/lists.en';
import { filterRuleKindsEn } from '../catalogues/filter-rule-kinds.en';
import { listColumnsEn } from '../catalogues/list-columns.en';
import { listScopeEn } from '../catalogues/list-scope.en';
import { listPresetsEn } from '../catalogues/list-presets.en';
import { levelNamesEn } from '../catalogues/level-names.en';

/** The catalogues whose file starts with `f` to `l` (#144): a sub-barrel keeps the barrel under the module-size limit, and adding a catalogue touches one of them. Static imports, so `TranslationKey` sees every key. */
export const enFL = {
  ...feedbackEn,
  ...federationFallbackEn,
  ...lengthUnitsFootEn,
  ...levelNamesEn,
  ...fillMaskEn,
  ...filterGroupsEn,
  ...filterOperatorsEn,
  ...flowAssistantEn,
  ...flowPanelEn,
  ...flowStartupEn,
  ...ganttWorkCalendarEn,
  ...geometryExportDialogsEn,
  ...georeferencingEn,
  ...germanyEn,
  ...groupsEn,
  ...handoverEn,
  ...hatchAddEn,
  ...hatchJoinedEn,
  ...hierarchyEn,
  ...hostedPlaceEn,
  ...idsPanelEn,
  ...ifcsheetTourEn,
  ...ifcsheetTourInviteEn,
  ...ionUploadEn,
  ...issueChangesEn,
  ...issueEn,
  ...issuePensEn,
  ...issueProgressEn,
  ...joineryEn,
  ...keyboardShortcutsEn,
  ...landXmlEn,
  ...loadPhaseEn,
  ...lineStyleEn,
  ...lineStylePlainEn,
  ...layerDuplicateEn,
  ...layersPanelEn,
  ...lensPanelEn,
  ...joineryCellEn,
  ...joineryHeadEn,
  ...joineryBlockEn,
  ...joineryReachEn,
  ...joinLinesEn,
  ...listScheduleEn,
  ...labelPresetsEn,
  ...labelPresetsMatchEn,
  ...labelAllTypeEn,
  ...listsEn,
  ...listPresetsEn,
  ...listColumnsEn,
  ...listScopeEn,
  ...filterRuleKindsEn,
  ...keptWorkEn,
} as const;
