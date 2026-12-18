/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The plans of a sheet that waits for all of them before it is sized to what they draw (`awaitsPlanSlots`): one plain line
 * in the middle of the drawing area, not an empty page and not a plan in a place it will leave. On a large model the wait
 * is long. Not printed: a sheet is exported once its drawings are in.
 */

import { useTranslation } from '@/i18n';
import type { Rect } from '@/project/sheet-frame';

export function HeldPlans({ label, area }: { label: boolean; area: Rect }) {
  const { t } = useTranslation();
  if (!label) return null;
  return (
    <text data-held-plans="" data-export-ignore-dxf="true" x={area.x + area.w / 2} y={area.y + area.h / 2} textAnchor="middle" dominantBaseline="middle"
      fontSize={6} fontFamily="ui-sans-serif, system-ui, sans-serif" fill="#888">
      {t('sheet.heldPlans')}
    </text>
  );
}
