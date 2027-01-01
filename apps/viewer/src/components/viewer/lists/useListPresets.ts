/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The lists the app brings along (`LIST_PRESETS`), named and described in the language of the app. A list run or copied from one
 * keeps the name it had then, as anything a person names.
 */

import { useTranslation, type TranslationKey } from '@/i18n';
import { LIST_PRESETS, type ListDefinition } from '@/lib/lists';

const WORDS: Readonly<Record<string, { name: TranslationKey; description: TranslationKey }>> = {
  'preset-wall-schedule': { name: 'lists.preset.wallSchedule.name', description: 'lists.preset.wallSchedule.description' },
  'preset-door-schedule': { name: 'lists.preset.doorSchedule.name', description: 'lists.preset.doorSchedule.description' },
  'preset-window-schedule': { name: 'lists.preset.windowSchedule.name', description: 'lists.preset.windowSchedule.description' },
  'preset-space-areas': { name: 'lists.preset.spaceAreas.name', description: 'lists.preset.spaceAreas.description' },
  'preset-zones-&-systems': { name: 'lists.preset.zonesSystems.name', description: 'lists.preset.zonesSystems.description' },
  'preset-all-elements': { name: 'lists.preset.allElements.name', description: 'lists.preset.allElements.description' },
};

export function useListPresets(): readonly ListDefinition[] {
  const { t } = useTranslation();
  return LIST_PRESETS.map((preset) => {
    const words = WORDS[preset.id];
    return words ? { ...preset, name: t(words.name), description: t(words.description) } : preset;
  });
}
