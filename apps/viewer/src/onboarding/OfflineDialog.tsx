/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/** Help, Use offline (#993): what it keeps, what it costs, where it stands, and the one button that changes it. */

import { useSyncExternalStore } from 'react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useTranslation, type TranslationKey } from '@/i18n';
import type { OfflineClient, OfflineStatus } from '@/offline/client';
import { offline as appOffline } from '@/offline/offline.boot';
import { WALL_DIALOG } from '@/components/viewer/wall/wall-type';

const pill = 'rounded-full border border-sky-300/30 px-3 py-1 text-sm text-sky-100 hover:border-sky-300/70';
const primary = 'rounded-full border border-sky-300/60 bg-sky-400/20 px-3 py-1 text-sm text-white hover:bg-sky-400/30';

const STATE: Record<OfflineStatus, TranslationKey> = {
  unavailable: 'offline.state.unavailable',
  off: 'offline.state.off',
  saving: 'offline.state.saving',
  ready: 'offline.state.ready',
  failed: 'offline.state.failed',
};

const megabytes = (bytes: number): number => Math.max(1, Math.round(bytes / 1e6));

interface OfflineDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  offline?: OfflineClient;
}

export function OfflineDialog({ open, onOpenChange, offline = appOffline }: OfflineDialogProps) {
  const { t } = useTranslation();
  const { status, progress, updateReady } = useSyncExternalStore(offline.subscribe, offline.getSnapshot, offline.getSnapshot);
  const said = status === 'saving' && progress
    ? t('offline.state.progress', { percent: Math.floor((progress.done / Math.max(1, progress.total)) * 100) })
    : t(STATE[status]);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className={WALL_DIALOG}>
        <DialogHeader>
          <DialogTitle>{t('offline.title')}</DialogTitle>
          <DialogDescription className="text-sm leading-relaxed text-sky-100">{t('offline.what')}</DialogDescription>
        </DialogHeader>
        <div className="grid gap-3 text-sm leading-relaxed text-sky-100">
          <p className="m-0">{t('offline.needs')}</p>
          <p className="m-0">{t('offline.install')}</p>
          {offline.build ? <p className="m-0" data-offline-cost>{t('offline.cost', { size: megabytes(offline.build.bytes), download: megabytes(offline.build.download) })}</p> : null}
          <output data-offline-state={status} className="block text-white">{said}</output>
          {updateReady ? <p className="m-0 text-white">{t('offline.update')}</p> : null}
        </div>
        <div className="flex justify-end gap-2">
          {updateReady ? <button type="button" className={primary} onClick={() => void offline.applyUpdate()}>{t('offline.reload')}</button> : null}
          {status === 'off' || status === 'failed' ? <button type="button" className={primary} onClick={() => void offline.enable()}>{t(status === 'off' ? 'offline.enable' : 'offline.retry')}</button> : null}
          {status === 'ready' ? <button type="button" className={pill} onClick={() => void offline.disable()}>{t('offline.disable')}</button> : null}
          <button type="button" className={pill} onClick={() => onOpenChange(false)}>{t('offline.close')}</button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
