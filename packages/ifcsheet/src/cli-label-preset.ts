/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * `ifcsheet build --label-preset <name>` (#1076): a label preset of the --project run on every plan of the set, as the
 * app's LABELALL runs it on the view in front. The preset and the label types its groups name are the project's own.
 */

import type { DraftEntity } from './draft-types.js';
import type { AnnotateSpec } from './annotate/spec.js';
import type { LabelPresetChoice } from './annotate/views.js';
import { labelTypeNamed, presetNamed, readLabelPresets } from './labels/label-preset.js';
import { projectLabelTypes } from './labels/label-spec-read.js';

export type LabelPresetOfProject =
  | { ok: true; choice: LabelPresetChoice; missing: string[] }
  | { ok: false; message: string };

/** The preset `name` of a project file's JSON, with its label types; the label types it names and the project lacks are `missing`. */
export function labelPresetOfProject(json: { labelPresets?: unknown; annotationTypes?: unknown }, name: string): LabelPresetOfProject {
  const presets = readLabelPresets(json.labelPresets);
  const preset = presetNamed(presets, name);
  if (!preset) {
    return { ok: false, message: presets.length ? `the project has no label preset "${name}"; it has ${presets.map((p) => `"${p.name}"`).join(', ')}` : 'the project has no label presets' };
  }
  const types = projectLabelTypes(json.annotationTypes);
  const missing = [...new Set(preset.groups.map((g) => g.labelType).filter((t) => !labelTypeNamed(types, t)))];
  return { ok: true, choice: { preset, types }, missing };
}

/**
 * What to annotate when a label preset is asked: TAGALL on the plans runs it. Without --annotate, TAGALL places none of its
 * own tags; with it, what --annotate asked is kept and TAGALL is added to the plans when it was not there.
 */
export function annotateWithLabelPreset(spec: AnnotateSpec | undefined): AnnotateSpec {
  if (!spec) return { choices: { plan: ['tagall'], elevation: [], section: [] }, tagParts: { doors: false, windows: false, rooms: false } };
  if (spec.choices.plan.includes('tagall')) return spec;
  return { ...spec, choices: { ...spec.choices, plan: ['tagall', ...spec.choices.plan] }, tagParts: { doors: false, windows: false, rooms: false } };
}

/** How many labels of the preset's types a run added: the drafts in `after` that `before` did not have. */
export function presetLabelsAdded(choice: LabelPresetChoice, before: readonly DraftEntity[], after: readonly DraftEntity[]): number {
  const ids = new Set(choice.preset.groups.flatMap((g) => labelTypeNamed(choice.types, g.labelType)?.id ?? []));
  const had = new Set(before.map((d) => d.id));
  return after.filter((d) => !had.has(d.id) && typeof d.params.atype === 'string' && ids.has(d.params.atype)).length;
}
