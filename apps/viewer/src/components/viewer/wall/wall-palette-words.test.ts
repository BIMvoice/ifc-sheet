/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The Wall's palette rows are found by the words a person types, not only by their labels
 * (docs/contributing/ux-principles.md, "Ask for what you want"; the Wall audit of 2026-12-17). Every row carried the
 * keywords "wall sheet" alone, so "cut" did not find Trim, "measure" did not find Dimension, "plot" did not find Print.
 */

import '@/test/setup-dom.js';
import { afterEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { WALL_KEY_COMMANDS, type WallKeyId } from '@/lib/commands/wall-key-commands';
import { buildWallCommands } from '../commandPaletteCommandsWall.js';
import { rankCommand } from '../commandPaletteSearch.js';
import { registerWallHandlers, type WallHandlers } from './wall-key-bus.js';

const WORDS: ReadonlyArray<readonly [string, WallKeyId]> = [
  ['cut', 'wall.draw.trim'], ['lengthen', 'wall.draw.extend'], ['round corner', 'wall.draw.fillet'], ['parallel', 'wall.draw.offset'],
  ['freehand', 'wall.draw.pen'], ['label', 'wall.tool.tag'], ['measure', 'wall.tool.dimaligned'], ['fill', 'wall.draw.hatch'],
  ['bevel', 'wall.draw.chamfer'], ['elevation', 'wall.tool.level'], ['zoom', 'wall.fit'], ['plot', 'wall.print'],
];

let unbind: (() => void) | null = null;
afterEach(() => { unbind?.(); unbind = null; });

describe('the Wall rows in the palette, found by plain words', () => {
  it('finds each tool by a word a person would type for it', () => {
    const all = Object.fromEntries(WALL_KEY_COMMANDS.map((c) => [c.id, () => {}])) as unknown as WallHandlers;
    unbind = registerWallHandlers({ current: all });
    const rows = buildWallCommands([]);
    const missed = WORDS.filter(([word, id]) => {
      const row = rows.find((r) => r.id === `wall:${id}`);
      assert.ok(row, id);
      return rankCommand(row, word) === 0;
    });
    assert.deepEqual(missed, []);
  });
});
