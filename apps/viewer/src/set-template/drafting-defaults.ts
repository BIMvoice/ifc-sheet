/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The drafting session's current settings an office template carries (#987): the pattern, scale and angle of the next
 * hatch, the text height, the current text and dimension style and layer, how dimensions run. Styles and layers are
 * named, not identified: the name is what a library merge keeps (`catalogue-merge.ts`), the id may change.
 */

import { nameKey } from '@/catalogue/catalogue-merge';
import { baseDraftSettings, currentLayerId, patchDraftSettings, setCurrentLayer } from '@/drafting/session';
import { useProjectStore } from '@/project/project-store';

export interface DraftingDefaults {
  hatchPattern?: string;
  hatchScale?: number;
  hatchAngle?: number;
  textHeight?: number;
  /** Names. */
  textStyle?: string;
  dimStyle?: string;
  layer?: string;
  dimContinuous?: boolean;
  dimAlign?: boolean;
}

type Named = readonly { id: string; name: string }[] | undefined;
const nameOf = (list: Named, id: string): string | undefined => list?.find((x) => x.id === id)?.name;
const idOf = (list: Named, name: string | undefined): string | undefined => (name === undefined ? undefined : list?.find((x) => nameKey(x.name) === nameKey(name))?.id);

export function captureDrafting(): DraftingDefaults {
  const d = baseDraftSettings();
  const s = useProjectStore.getState();
  const [textStyle, dimStyle, layer] = [nameOf(s.textStyles, d.currentTextStyle), nameOf(s.dimStyles, d.currentDimStyle), nameOf(s.draftLayers, currentLayerId())];
  return {
    hatchPattern: d.hatchPattern, hatchScale: d.hatchScale, hatchAngle: d.hatchAngle, textHeight: d.textHeight,
    ...(textStyle ? { textStyle } : {}), ...(dimStyle ? { dimStyle } : {}), ...(layer ? { layer } : {}),
    dimContinuous: d.dimContinuous, dimAlign: d.dimAlign,
  };
}

/** What the JSON holds of the settings, each checked on its own; undefined when it is not an object. */
export function readDrafting(v: unknown): DraftingDefaults | undefined {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return undefined;
  const o = v as Record<string, unknown>;
  const text = (key: keyof DraftingDefaults) => (typeof o[key] === 'string' && o[key] !== '' ? { [key]: o[key] } : {});
  const number = (key: keyof DraftingDefaults, above = -Infinity) => (typeof o[key] === 'number' && Number.isFinite(o[key]) && o[key] > above ? { [key]: o[key] } : {});
  const flag = (key: keyof DraftingDefaults) => (typeof o[key] === 'boolean' ? { [key]: o[key] } : {});
  return { ...text('hatchPattern'), ...number('hatchScale', 0), ...number('hatchAngle'), ...number('textHeight', 0), ...text('textStyle'), ...text('dimStyle'), ...text('layer'), ...flag('dimContinuous'), ...flag('dimAlign') };
}

/** Make the session draft with `d`, over what the project now holds; a style or layer it does not have leaves the current one. */
export function applyDrafting(d: DraftingDefaults): void {
  const s = useProjectStore.getState();
  const { textStyle: textName, dimStyle: dimName, layer: layerName, ...rest } = d;
  const [textStyle, dimStyle, layer] = [idOf(s.textStyles, textName), idOf(s.dimStyles, dimName), idOf(s.draftLayers, layerName)];
  patchDraftSettings({ ...rest, ...(textStyle ? { currentTextStyle: textStyle } : {}), ...(dimStyle ? { currentDimStyle: dimStyle } : {}), annotationType: null });
  if (layer) setCurrentLayer(layer);
}
