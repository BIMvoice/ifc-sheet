/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Two buttons in the ribbon's tab strip, so they stay in reach on every tab (#1027):
 * Drafting standards, and Drafting standards on its Layers tab. Both open the one
 * dialog through `openStandards`, as the Annotations tab and the drawing tab do.
 */

import { Layers } from 'lucide-react';
import { DraftingStandards } from '@/icons';
import { Button } from '@/components/ui/button';
import { useTranslation } from '@/i18n';
import { openStandards } from '@/project/standards-dialog-store';

export function RibbonStandardsButtons() {
  const { t } = useTranslation();
  return (
    <div className="mr-1 flex items-center gap-1">
      <Button variant="ghost" size="sm" className="h-8 gap-1.5 whitespace-nowrap text-xs" onClick={() => openStandards('text')}>
        <DraftingStandards className="h-3.5 w-3.5" aria-hidden="true" />
        {t('standards.open')}
      </Button>
      <Button variant="ghost" size="sm" className="h-8 gap-1.5 whitespace-nowrap text-xs" onClick={() => openStandards('layers')}>
        <Layers className="h-3.5 w-3.5" aria-hidden="true" />
        {t('standards.tab.layers')}
      </Button>
    </div>
  );
}
