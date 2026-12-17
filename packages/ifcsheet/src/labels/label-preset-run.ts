/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Running a label preset (#828, #1076) on one view: which elements each group labels (`planLabelPreset`), where each label
 * goes beside its element, clear of the view's elements, the annotations already there and the labels placed before it
 * (`layoutLabels`), and the drafts. The engine's twin of the app's LABELALL with a preset, so `ifcsheet build
 * --label-preset` labels a set as the app does.
 */

import type { AnnotationType } from '../annotation-type.js';
import type { DraftEntity, Pt } from '../draft-types.js';
import type { RectsOf } from '../dimall/measure.js';
import { labelDraft, labelSize, type LabelEnv, type LabelPlacement } from './label-draft.js';
import { layoutElementOf, layoutLabels } from './label-layout.js';
import type { LabelTarget } from './label-place.js';
import { planLabelPreset, type LabelPreset } from './label-preset.js';
import type { ViewElement } from './view-elements.js';

export interface LabelPresetRunInputs {
  /** Every element the view draws: what a label keeps clear of. */
  elements: readonly ViewElement[];
  /** The elements a group may label. */
  targets: readonly LabelTarget[];
  /** The drafts on the view: an element with a label of a group's type gets no second one, and the labels keep clear of them. */
  existing: readonly DraftEntity[];
  placement: LabelPlacement;
  env: LabelEnv;
  rectsOf: RectsOf;
  /** A detail's area, drawing metres: only what stands in it is labelled. */
  crop?: { min: Pt; max: Pt };
}

export interface LabelPresetRun {
  add: DraftEntity[];
  /** The label types the preset names that `types` does not have: their groups label nothing. */
  missing: string[];
}

const inCrop = (p: Pt, crop: { min: Pt; max: Pt } | undefined): boolean => !crop || (p.x >= crop.min.x && p.x <= crop.max.x && p.y >= crop.min.y && p.y <= crop.max.y);

/** What `preset` adds to one view, with the project's label types `types`. */
export function runLabelPreset(preset: LabelPreset, types: readonly AnnotationType[], inputs: LabelPresetRunInputs): LabelPresetRun {
  const { env, placement: at } = inputs;
  const targets = inputs.targets.filter((t) => inCrop(t.anchor, inputs.crop));
  const plans = planLabelPreset(preset, targets, types, inputs.existing, env.read);
  const missing = [...new Set(plans.filter((p) => !p.type).map((p) => p.group.labelType))];
  const elements = inputs.elements.map(layoutElementOf);
  const placed: DraftEntity[] = [...inputs.existing];
  const add: DraftEntity[] = [];
  for (const { type, targets: plan } of plans) {
    if (!type || plan.length === 0) continue;
    const items = plan.flatMap((t) => {
      const size = labelSize(env, type, t.guid, at.textHeight, at.locale);
      return size ? [{ id: String(t.renderId), ring: t.ring, ...size }] : [];
    });
    const centres = layoutLabels(items, { elements, annotations: inputs.rectsOf(placed), paperUnit: at.paperUnit, ...(type.label?.gap === undefined ? {} : { gapMm: type.label.gap }) });
    for (const t of plan) {
      const draft = labelDraft(env, type, t.guid, centres.get(String(t.renderId))?.centre ?? t.anchor, at, t.ring);
      if (draft) {
        add.push(draft);
        placed.push(draft);
      }
    }
  }
  return { add, missing };
}
