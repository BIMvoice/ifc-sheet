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
import { holdsUnvouchedDimensions, projectArrivals } from '@/project/unvouched-dimensions';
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

/** The loaded models' keys when they are loaded whole and the project in front is of these models and has a dimension; else null. */
export function projectOfLoadedModels(): string | null {
  const project = useProjectStore.getState(), viewer = useViewerStore.getState();
  if (!project.drafts.some((d) => d.shape.type === 'dimension')) return null;
  if (viewer.loading || viewer.geometryStreamingActive || modelVersionSwapActive() || useWhatChanged.getState().running) return null;
  const { refs } = loadedModels();
  return refs.length > 0 && refs.length === project.models.length && refs.every((r) => project.models.some((m) => m.key === r.key)) ? refs.map((r) => r.key).join('\n') : null;
}

/** A recorded state says whether the project holds dimensions nobody has measured on it, as they come, are measured, and an undo brings them back. */
function keepStateTrue(): void {
  const { modelState, drafts } = useProjectStore.getState();
  const holds = holdsUnvouchedDimensions(drafts);
  if (!modelState || holds === (modelState.unmeasured ?? false)) return;
  const { unmeasured: _was, ...state } = modelState;
  useProjectStore.setState({ modelState: holds ? { ...state, unmeasured: true } : state });
}

const SETTLE_MS = 3_000;

/**
 * Records the reference a moment after the project gets its first dimension. For a project that came with dimensions nobody can
 * vouch for, `offer` is called instead, once. Returns the way to stop.
 */
export function watchForReference(settleMs = SETTLE_MS, offer: () => void = () => {}): () => void {
  let timer: ReturnType<typeof setTimeout> | null = null, offered = 0;
  const waiting = (): boolean => {
    const { modelState, drafts } = useProjectStore.getState();
    return holdsUnvouchedDimensions(drafts) ? offered !== projectArrivals() : !modelState;
  };
  const settle = async (): Promise<void> => {
    timer = null;
    const key = projectOfLoadedModels();
    if (!key || !waiting()) return;
    if (holdsUnvouchedDimensions(useProjectStore.getState().drafts)) { offered = projectArrivals(); offer(); return; }
    const current = await currentSnapshot();
    // Not when other models or another project came in front while it was read. No edit of the person's: the project is as saved as it was.
    const { modelState, drafts } = useProjectStore.getState();
    if (current && !modelState && !holdsUnvouchedDimensions(drafts) && projectOfLoadedModels() === key) useProjectStore.setState({ modelState: current });
  };
  const check = (): void => {
    if (timer === null && waiting() && projectOfLoadedModels()) timer = setTimeout(() => { settle().catch((err: unknown) => console.warn('[whatchanged] the model the dimensions were measured on could not be recorded', err)); }, settleMs);
  };
  const stops = [
    useProjectStore.subscribe((now, before) => {
      if (now.drafts !== before.drafts || now.modelState !== before.modelState) keepStateTrue();
      if (now.drafts !== before.drafts || now.models !== before.models) check();
    }),
    // A measuring that found every figure right changes no dimension, and the state may be recorded from then on.
    useWhatChanged.subscribe((now, before) => { if (before.running && !now.running) { keepStateTrue(); check(); } }),
    // A project can be in front before its model is loaded whole.
    useViewerStore.subscribe((now, before) => { if ((before.loading && !now.loading) || (before.geometryStreamingActive && !now.geometryStreamingActive)) check(); }),
  ];
  check();
  return () => { for (const stop of stops) stop(); if (timer !== null) clearTimeout(timer); };
}
