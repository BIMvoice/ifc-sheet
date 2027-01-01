/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import type { TranslationValue } from '../types';

/** What a filter rule asks about, in the rule menu and on the rule itself (`ruleKindKey`). */
export const filterRuleKindsEn = {
  'filterRuleControls.kind.model': 'Model',
  'filterRuleControls.kind.modelTag': 'Model Tag',
  'filterRuleControls.kind.storey': 'Storey',
  'filterRuleControls.kind.ifcType': 'IFC Type',
  'filterRuleControls.kind.predefinedType': 'Predefined Type',
  'filterRuleControls.kind.name': 'Name',
  'filterRuleControls.kind.globalId': 'Global ID',
  'filterRuleControls.kind.attribute': 'Attribute',
  'filterRuleControls.kind.property': 'Property',
  'filterRuleControls.kind.quantity': 'Quantity',
  'filterRuleControls.kind.material': 'Material',
  'filterRuleControls.kind.classification': 'Classification',
  'filterRuleControls.kind.elevation': 'Elevation',
  'filterRuleControls.kind.type': 'Type Name',
  'filterRuleControls.kind.parent': 'Parent',
  'filterRuleControls.kind.group': 'Group',
  'filterRuleControls.kind.modelFact': 'Model fact',
  'filterRuleControls.kind.listCondition': 'List value',
} as const satisfies Record<string, TranslationValue>;
