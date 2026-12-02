/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * How what changed is shown (#972), and the highlight's state. The choice is the project's (`changeMarking`, saved with it;
 * absent: clouds, as before). The highlight is the changed elements drawn in red on the drawings in the app, never on a
 * print: the elements are kept by GlobalId in `useWhatChanged` (not saved: the next run finds them again), and a
 * view draws them in an overlay the exports leave out (`components/viewer/whatchanged/useChangeHighlight.ts`).
 */

import { useProjectStore } from '@/project/project-store';
import { useWhatChanged } from './baseline';
import type { ChangeMarking } from './marking-kinds';

export { CHANGE_MARKINGS, type ChangeMarking } from './marking-kinds';

/** What the project chose; clouds when it chose nothing. */
export const changeMarkingOf = (s: { changeMarking?: ChangeMarking } = useProjectStore.getState()): ChangeMarking => s.changeMarking ?? 'clouds';

/** Choose how changes are shown from now on; saved with the project. */
export function setChangeMarking(mode: ChangeMarking): void {
  if (changeMarkingOf() === mode) return;
  useProjectStore.setState({ changeMarking: mode === 'clouds' ? undefined : mode, dirty: true });
}

/** The changed elements to highlight, replacing the last run's; shown. */
export function setHighlight(guids: Iterable<string>): void {
  useWhatChanged.setState({ highlightGuids: new Set(guids), highlightShown: true });
}

/** Show or hide the highlight without forgetting what it marks. */
export function showHighlight(shown: boolean): void {
  useWhatChanged.setState({ highlightShown: shown });
}

/** Forget what is highlighted. */
export function clearHighlight(): void {
  useWhatChanged.setState({ highlightGuids: new Set<string>(), highlightShown: true });
}
