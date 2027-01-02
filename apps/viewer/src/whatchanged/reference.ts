/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The model state a project's dimensions were measured on, kept from the first dimension on: a newer version of the model is then
 * compared with it on every way in (Continue, Reload, a project file). Recorded once, a moment after the dimension, and only while
 * the project refers to the models that are loaded: on any other it would say the dimensions were measured where they were not. Nor
 * while it holds dimensions it came with and no state (`unvouched-dimensions.ts`), until they are measured.
 */

import { modelVersionSwapActive } from '@/project/model-version';
import { useProjectStore } from '@/project/project-store';
import { loadedModels } from '@/project/project-sync';
import { holdsUnvouchedDimensions } from '@/project/unvouched-dimensions';
import { useViewerStore } from '@/store';
import { useWhatChanged } from './baseline';
import { currentSnapshot } from './current';

/** The reference, recorded from the loaded model when the project has none. False when there is no model to record. */
export async function ensureReference(): Promise<boolean> {
  if (useProjectStore.getState().modelState) return true;
  const current = await currentSnapshot();
  if (!current) return false;
  useProjectStore.setState({ modelState: current, dirty: true });
  return true;
}

/** The loaded models' keys when the project in front has a dimension, no reference, and is a project of these models; else null. */
function due(): string | null {
  const project = useProjectStore.getState(), viewer = useViewerStore.getState();
  if (project.modelState || !project.drafts.some((d) => d.shape.type === 'dimension')) return null;
  if (holdsUnvouchedDimensions(project.drafts)) return null;
  if (viewer.loading || viewer.geometryStreamingActive || modelVersionSwapActive() || useWhatChanged.getState().running) return null;
  const { refs } = loadedModels();
  return refs.length > 0 && refs.length === project.models.length && refs.every((r) => project.models.some((m) => m.key === r.key)) ? refs.map((r) => r.key).join('\n') : null;
}

const SETTLE_MS = 3_000;

/** Records the reference a moment after the project gets its first dimension. Returns the way to stop. */
export function watchForReference(settleMs = SETTLE_MS): () => void {
  let timer: ReturnType<typeof setTimeout> | null = null;
  const record = async (): Promise<void> => {
    timer = null;
    const key = due();
    if (!key) return;
    const current = await currentSnapshot();
    // Not when other models came in front, or the project went, while it was read. No edit of the person's: the project is as saved as it was.
    if (current && due() === key) useProjectStore.setState({ modelState: current });
  };
  const check = (): void => {
    if (timer === null && due()) timer = setTimeout(() => { record().catch((err: unknown) => console.warn('[whatchanged] the model the dimensions were measured on could not be recorded', err)); }, settleMs);
  };
  const unsubscribe = useProjectStore.subscribe((now, before) => { if (now.drafts !== before.drafts || now.models !== before.models) check(); });
  // A measuring that found every figure right changes no dimension, and the state may be recorded from then on.
  const unwatch = useWhatChanged.subscribe((now, before) => { if (before.running && !now.running) check(); });
  check();
  return () => { unsubscribe(); unwatch(); if (timer !== null) clearTimeout(timer); };
}
