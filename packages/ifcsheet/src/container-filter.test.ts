/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import { describe, expect, it } from 'vitest';
import { containerShows, hasContainerFilter, isolateContainer, orphanContainers, readContainers, setContainerShown, type ContainerNode } from './container-filter.js';

// Site > Building > (Ground, Upper > Room)
const SITE = 'site', BUILDING = 'building', GROUND = 'ground', UPPER = 'upper', ROOM = 'room';
const node = (id: string, chain: string[], below: string[] = []): ContainerNode => ({ id, chain, below });
const NODES = {
  [GROUND]: node(GROUND, [GROUND, BUILDING, SITE]),
  [UPPER]: node(UPPER, [UPPER, BUILDING, SITE], [ROOM]),
  [ROOM]: node(ROOM, [ROOM, UPPER, BUILDING, SITE]),
  [BUILDING]: node(BUILDING, [BUILDING, SITE], [GROUND, UPPER, ROOM]),
};

describe('a view limited to containers (#933)', () => {
  it('draws everything when it says nothing', () => {
    expect(containerShows(undefined, [GROUND, BUILDING])).toBe(true);
    expect(containerShows(undefined, [])).toBe(true);
    expect(hasContainerFilter({})).toBe(false);
  });

  it('"only" keeps a container with what is in its child containers, and leaves out its ancestors\' own elements', () => {
    const only = isolateContainer(UPPER);
    expect(containerShows(only, [UPPER, BUILDING, SITE])).toBe(true);
    expect(containerShows(only, [ROOM, UPPER, BUILDING, SITE])).toBe(true);
    expect(containerShows(only, [GROUND, BUILDING, SITE])).toBe(false);
    expect(containerShows(only, [BUILDING, SITE])).toBe(false);
    expect(containerShows(only, [])).toBe(false);
  });

  it('hiding a container hides its child containers, and nothing else', () => {
    const hidden = setContainerShown(undefined, NODES[UPPER], false);
    expect(hidden).toEqual({ hidden: [UPPER] });
    expect(containerShows(hidden, [ROOM, UPPER, BUILDING])).toBe(false);
    expect(containerShows(hidden, [GROUND, BUILDING])).toBe(true);
    expect(containerShows(hidden, [])).toBe(true);
  });

  it('ticking a container shows everything in it, and joins a limit it stood outside of', () => {
    const limited = isolateContainer(UPPER);
    expect(setContainerShown(limited, NODES[GROUND], true)).toEqual({ only: [UPPER, GROUND] });
    // Inside the limit, ticking a hidden room only lets it go.
    const roomOut = setContainerShown(limited, NODES[ROOM], false);
    expect(roomOut).toEqual({ only: [UPPER], hidden: [ROOM] });
    expect(setContainerShown(roomOut, NODES[ROOM], true)).toEqual({ only: [UPPER] });
    // Ticking the building lets go of what was hidden below it.
    expect(setContainerShown({ hidden: [GROUND, ROOM] }, NODES[BUILDING], true)).toBeUndefined();
  });

  it('says which containers the model no longer has', () => {
    expect(orphanContainers({ only: [UPPER, 'gone'], hidden: ['gone', 'also-gone'] }, (id) => id === UPPER)).toEqual(['gone', 'also-gone']);
    expect(orphanContainers(undefined, () => false)).toEqual([]);
  });

  it('reads a file\'s containers, dropping what is not a list of GlobalIds', () => {
    expect(readContainers({ only: [UPPER, 3, ''], hidden: 'x' })).toEqual({ only: [UPPER] });
    expect(readContainers({ only: [], hidden: [] })).toBeUndefined();
    expect(readContainers('nope')).toBeUndefined();
    expect(readContainers([UPPER])).toBeUndefined();
  });
});
