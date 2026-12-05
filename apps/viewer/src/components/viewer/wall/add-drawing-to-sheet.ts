/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/** What "Add a drawing" does with a view it found or made, for the sheet in front: step to the sheet it hung on, or say why it did not and offer to place it here. */

import { toast } from '@/components/ui/toast';
import type { TranslationKey } from '@/i18n';
import { addViewToSheet, placeViewHere } from '@/project/add-view-to-sheet';
import type { ModelExtent } from '@/project/drawing-set';
import { useProjectStore } from '@/project/project-store';
import type { ProjectSheet } from '@/project/types';

type T = (key: TranslationKey, values?: Record<string, string | number>) => string;

export function addDrawingToSheet(sheet: ProjectSheet, viewId: string, extent: ModelExtent | null, step: (sheetId: string) => void, choose: (viewportId: string | null) => void, t: T): void {
  const added = addViewToSheet(sheet.id, viewId, extent);
  if (added.kind === 'hung') {
    if (added.sheetId !== sheet.id) step(added.sheetId);
    return;
  }
  if (added.kind === 'placed') {
    choose(added.viewportId);
    return;
  }
  if (added.kind === 'none') return;
  const name = useProjectStore.getState().views.find((v) => v.id === viewId)?.name ?? '';
  if (added.kind === 'here') {
    toast.info(t('placedElsewhere.here', { name }));
    return;
  }
  const sheets = added.sheets.map((s) => s.number).join(', ');
  toast.info(t('placedElsewhere.notice', { name, sheets }), { label: t('placedElsewhere.place'), onClick: () => choose(placeViewHere(sheet.id, viewId)) });
}
