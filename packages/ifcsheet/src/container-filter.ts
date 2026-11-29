/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * A view limited to IFC spatial containers (#933): the way Bonsai isolates a container, but kept by the view and drawn from.
 *
 * A view names containers (IfcSite, IfcBuilding, IfcBuildingStorey, IfcSpace, IfcSpatialZone, an IfcFacility part…) by GlobalId, so what
 * it says survives a reload of an edited IFC. Two lists:
 *  - `only`: the drawing is limited to these containers, each with everything in its child containers;
 *  - `hidden`: these containers, with their child containers, are left out.
 * An element is drawn when its container chain (its own container, that one's parent, up to the site) meets `only` (or `only` is not
 * set) and does not meet `hidden`. An ancestor of an isolated container is not in the isolation: its own elements stay out.
 *
 * The app reads the chain of an element from the model (an element's parts and the fillings of its openings are in its container);
 * what is decided from the chain, and every edit of the two lists, is here, so the app, the CLI and MCP agree.
 */

import type { GlobalId, ViewGraphics } from './view-graphics-types.js';

/** The containers a view is limited to or leaves out. A view that says neither has none (`undefined`). */
export interface ViewContainers {
  only?: GlobalId[];
  hidden?: GlobalId[];
}

/** Whether `graphics` limits the drawing by container (a view that does not takes the cheap path everywhere). */
export function hasContainerFilter(graphics: ViewGraphics | undefined): graphics is ViewGraphics & { containers: ViewContainers } {
  return !!graphics?.containers && ((graphics.containers.only?.length ?? 0) > 0 || (graphics.containers.hidden?.length ?? 0) > 0);
}

/**
 * Whether the view draws an element whose containers are `chain` (the nearest first, up to the site; empty when it is in none).
 * A spatial element drawn itself (an IfcSpace) has its own GlobalId first in the chain.
 */
export function containerShows(containers: ViewContainers | undefined, chain: readonly GlobalId[]): boolean {
  if (!containers) return true;
  if (containers.only?.length && !chain.some((id) => containers.only!.includes(id))) return false;
  return !(containers.hidden?.length && chain.some((id) => containers.hidden!.includes(id)));
}

/** A container as the tick list knows it: itself and its parents (`chain`, itself first), and the containers below it. */
export interface ContainerNode {
  id: GlobalId;
  chain: readonly GlobalId[];
  below: readonly GlobalId[];
}

/** The two lists with the empty one taken off, or `undefined` when nothing is left. */
function tidy(only: readonly GlobalId[] | undefined, hidden: readonly GlobalId[] | undefined): ViewContainers | undefined {
  const out: ViewContainers = {};
  if (only?.length) out.only = [...new Set(only)];
  if (hidden?.length) out.hidden = [...new Set(hidden)];
  return out.only || out.hidden ? out : undefined;
}

/** "Only this": the view is limited to `id` (and what is in it); nothing else it said about containers stays. */
export function isolateContainer(id: GlobalId): ViewContainers {
  return { only: [id] };
}

/**
 * Show or hide one container in the view. Showing a container shows everything in it (what was hidden in it or around it is let go,
 * and, when the view is limited, the container joins the limit); hiding it leaves it and its child containers out.
 */
export function setContainerShown(containers: ViewContainers | undefined, node: ContainerNode, shown: boolean): ViewContainers | undefined {
  const hidden = containers?.hidden ?? [];
  const only = containers?.only ?? [];
  if (!shown) return tidy(only, [...hidden, node.id]);
  const drop = new Set([...node.chain, ...node.below]);
  const kept = hidden.filter((id) => !drop.has(id));
  const limited = only.length > 0;
  return tidy(limited && !node.chain.some((id) => only.includes(id)) ? [...only, node.id] : only, kept);
}

/** The containers `containers` names that `present` does not know, in the order they were named (what the model lost on a reload). */
export function orphanContainers(containers: ViewContainers | undefined, present: (globalId: GlobalId) => boolean): GlobalId[] {
  if (!containers) return [];
  return [...new Set([...(containers.only ?? []), ...(containers.hidden ?? [])])].filter((id) => !present(id));
}

/** The containers a view's file says; anything that is not a list of GlobalIds is dropped, never fatal. */
export function readContainers(raw: unknown): ViewContainers | undefined {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return undefined;
  const ids = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && x.length > 0) : []);
  const r = raw as Record<string, unknown>;
  return tidy(ids(r.only), ids(r.hidden));
}
