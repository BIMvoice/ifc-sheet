/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * What the card and the drafting command do with the spatial containers of a view (#933): show or hide one, draw only one, bring
 * them all back, forget the ones the model no longer has, make a new drawing of one. Plain functions on the project store, one undo
 * step each. The rules of the two lists are the engine's (`container-filter.ts`); the view keeps them in its OWN graphics, by GlobalId.
 */

import { isolateContainer, orphanContainers, setContainerShown, type GlobalId, type ViewContainers } from '@bimvoice/ifcsheet';
import { runAsOneUndoStep } from '@/drafting/draft-store';
import { duplicateProjectView, renameProjectItem, useProjectStore } from './project-store';
import { containerNodeOf, containerTree, knownContainers } from './view-containers';
import type { ProjectView, ViewGraphics } from './types';

/** Set the containers of a view, in one undo step. `undefined` takes the limit off. */
function setContainers(viewId: string, containers: ViewContainers | undefined): void {
  runAsOneUndoStep(() => {
    const state = useProjectStore.getState();
    useProjectStore.setState({
      views: state.views.map((v) => {
        if (v.id !== viewId) return v;
        const { containers: _old, ...rest } = v.graphics ?? {};
        const graphics: ViewGraphics = containers ? { ...rest, containers } : rest;
        const { graphics: _g, ...view } = v;
        return (Object.keys(graphics).length > 0 ? { ...view, graphics } : view) as ProjectView;
      }),
      dirty: true,
    });
  });
}

const containersOf = (viewId: string): ViewContainers | undefined => useProjectStore.getState().views.find((v) => v.id === viewId)?.graphics?.containers;

/** The view draws only this container, and what is in it ("Only this"). */
export function isolateViewContainer(viewId: string, globalId: GlobalId): void {
  setContainers(viewId, isolateContainer(globalId));
}

/** Show or hide one container in the view; the 3D view and the other drawings keep theirs. */
export function setViewContainerShown(viewId: string, globalId: GlobalId, shown: boolean): void {
  const node = containerNodeOf(globalId);
  if (node) setContainers(viewId, setContainerShown(containersOf(viewId), node, shown));
}

/** Bring every container back. */
export function showAllContainers(viewId: string): void {
  setContainers(viewId, undefined);
}

/** Forget the containers the model no longer has (once the person has looked at them). */
export function forgetContainers(viewId: string, globalIds: readonly GlobalId[]): void {
  const containers = containersOf(viewId);
  if (!containers) return;
  const drop = new Set(globalIds);
  const only = containers.only?.filter((id) => !drop.has(id));
  const hidden = containers.hidden?.filter((id) => !drop.has(id));
  setContainers(viewId, only?.length || hidden?.length ? { ...(only?.length ? { only } : {}), ...(hidden?.length ? { hidden } : {}) } : undefined);
}

/** The containers the view names that the loaded models do not have (none until a model is loaded). */
export function missingContainers(viewId: string): GlobalId[] {
  const known = knownContainers();
  return known.size === 0 ? [] : orphanContainers(containersOf(viewId), (id) => known.has(id));
}

/**
 * A new drawing of the same kind as `viewId`, limited to one container: the view is copied (settings, scale, template) and named for the
 * container, which is all it shows. One undo step. Placing it on a sheet is the usual way. Null when the view or the container is gone.
 */
export function newViewFromContainer(viewId: string, globalId: GlobalId): string | null {
  const entry = containerTree().byId.get(globalId);
  const source = useProjectStore.getState().views.find((v) => v.id === viewId);
  if (!entry || !source) return null;
  let made: string | null = null;
  runAsOneUndoStep(() => {
    made = duplicateProjectView(viewId);
    if (!made) return;
    renameProjectItem(made, `${source.name} - ${entry.name}`);
    isolateViewContainer(made, globalId);
  });
  return made;
}
