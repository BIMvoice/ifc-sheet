/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import { useMemo } from 'react';
import { useProjectStore } from '@/project/project-store';
import { useViewerStore } from '@/store';
import { useWhatChanged } from './baseline';
import { typedDifferences, type TypedDifference } from './typed-values';

const NONE: readonly string[] = [];

/**
 * The typed texts the model now contradicts (#992), for the What changed panel and the marks on the drawing: of the elements
 * the last comparison found changed, kept up to date as the drafts are edited. Empty when no comparison has run.
 */
export function useTypedDifferences(viewId?: string): TypedDifference[] {
  const changed = useWhatChanged((s) => s.result?.changedGuids) ?? NONE;
  const drafts = useProjectStore((s) => s.drafts);
  // A model edit or a new load changes what the model says.
  const models = useViewerStore((s) => s.models);
  const mutationVersion = useViewerStore((s) => s.mutationVersion);
  return useMemo(() => {
    if (changed.length === 0) return [];
    const all = typedDifferences(drafts, new Set(changed));
    return viewId === undefined ? all : all.filter((d) => d.viewId === viewId);
  }, [changed, drafts, models, mutationVersion, viewId]);
}
