/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The quiet sign beside Save while the last autosave was refused (#1066): the alert is told once, this stays until a
 * write goes through, also after a save to a file when the storage is still full. Its title says why; a click saves.
 */

import { useTranslation } from '@/i18n';
import { useAutosaveState } from '@/project/autosave-notice';
import { exportProjectFile } from '@/project/project-file';
import { projectDocument, useProjectStore } from '@/project/project-store';

export function AutosaveSign({ className }: { className: string }) {
  const { t } = useTranslation();
  const refused = useAutosaveState((s) => s.refused);
  if (!refused) return null;
  return (
    <button
      type="button"
      data-autosave-sign
      title={t('autosaveFull.signTitle')}
      className={`${className} !border-amber-300/50 !text-amber-200`}
      onClick={() => {
        exportProjectFile(projectDocument());
        useProjectStore.setState({ dirty: false });
      }}
    >
      {t('autosaveFull.sign')}
    </button>
  );
}
