/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * A project put in front on another version of its model than it was saved on, with nothing to compare the two by: every view is
 * measured again (`renew-dimensions.ts`) and the What changed panel keeps what came of it. Continuing an earlier project without a
 * kept model state comes here (`continue-earlier.ts`), and opening a project file on a newer model does.
 */

import { toast } from '@/components/ui/toast';
import { resolve } from '@/i18n/registry';
import { keepProjectForNewVersion } from '@/project/model-version';
import { useProjectStore } from '@/project/project-store';
import { loadedModels } from '@/project/project-sync';
import { setResult, useWhatChanged } from './baseline';
import { renewDimensions, type RenewedDimensions } from './renew-dimensions';
import { dimensionLines } from './say';

export async function measureAgain(): Promise<RenewedDimensions> {
  setResult(null);
  useWhatChanged.setState({ running: true });
  try {
    const dimensions = await renewDimensions(null, []);
    useWhatChanged.setState({ continued: dimensions });
    return dimensions;
  } finally {
    useWhatChanged.setState({ running: false });
  }
}

/**
 * Whether the project in front was saved on another version of the models that are loaded: as many models, not the same files, and a
 * storey in common. A project of another building is left as it is, and so is one with a model missing, whose walls are not here to measure to.
 */
export function onAnotherVersion(): boolean {
  const { models, views } = useProjectStore.getState();
  const { refs, storeys } = loadedModels();
  if (refs.length === 0 || refs.length !== models.length || refs.every((r) => models.some((m) => m.key === r.key))) return false;
  const loaded = new Set(storeys.flatMap((s) => (s.globalId ? [s.globalId] : [])));
  return views.some((v) => v.kind === 'plan' && v.level.storeyGlobalIds.some((g) => loaded.has(g)));
}

/** After a project file is opened: its dimensions are measured on the model in front when that is another version, and the person is told. `open` shows the What changed panel. */
export async function measureOpenedProject(open: () => void): Promise<RenewedDimensions | null> {
  if (useWhatChanged.getState().running || !onAnotherVersion()) return null;
  keepProjectForNewVersion(loadedModels().refs);
  const dimensions = await measureAgain();
  const lines = dimensionLines(dimensions);
  if (lines.length > 0) toast.success([resolve('renewedDimensions.opened'), ...lines].join(' '), dimensions.byHand.length > 0 ? { label: resolve('renewedDimensions.open'), onClick: open } : undefined);
  return dimensions;
}

function sayFailure(err: unknown): void {
  console.warn('[whatchanged] the dimensions could not be measured again', err);
  toast.error(resolve('renewedDimensions.failed', { reason: err instanceof Error ? err.message : String(err) }));
}

/** `measureOpenedProject` for a button's handler: a failure is said, and the project stays open. */
export function measureOpened(open: () => void): void {
  measureOpenedProject(open).catch(sayFailure);
}

/** The person asked for it: every view is measured, and what came of it is said, also when every figure was right. */
export function measureAsked(open: () => void): void {
  if (useWhatChanged.getState().running) return;
  measureAgain().then((dimensions) => {
    const lines = dimensionLines(dimensions);
    toast.success(lines.length > 0 ? lines.join(' ') : resolve('renewedDimensions.allRight'), dimensions.byHand.length > 0 ? { label: resolve('renewedDimensions.open'), onClick: open } : undefined);
  }).catch(sayFailure);
}

/** A project came with dimensions and no word of the model they were measured on: said once, with the way to measure them. Nothing changes by itself. */
export function offerToMeasure(open: () => void): void {
  toast.info(resolve('renewedDimensions.unvouched'), { label: resolve('renewedDimensions.again'), onClick: () => measureAsked(open) });
}
