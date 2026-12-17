/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The annotate tools the Wall's own palette rows do not list are in the palette
 * too, found by the words a person would type (docs/contributing/ux-principles.md,
 * "Ask for what you want"). Until 2026-12-17 they were on the ribbon only, so with
 * the ribbon hidden a linear dimension or a grid axis had no way in but a typed alias.
 */

import '@/test/setup-dom.js';
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { paletteSurfaceCommands } from './surface-commands.js';
import { rankCommand } from './commandPaletteSearch.js';

/** Each tool, and a plain query that must find it. */
const PLAIN_WORDS: ReadonlyArray<readonly [string, string]> = [
  ['annotate:standards', 'layers'],
  ['annotate:label', 'label'],
  ['annotate:label-all', 'label all'],
  ['annotate:dim-linear', 'linear dimension'],
  ['annotate:dim-radius', 'radius'],
  ['annotate:dim-diameter', 'diameter'],
  ['annotate:dim-angular', 'angle'],
  ['annotate:level-align', 'align level'],
  ['annotate:axis', 'grid'],
  ['annotate:make-symbol', 'make symbol'],
  ['annotate:edit-symbol', 'explode'],
  ['annotate:legend', 'legend'],
  ['annotate:load-pattern', 'load pattern'],
];

describe('annotate tools in the palette (UX principles, "Ask for what you want")', () => {
  const rows = paletteSurfaceCommands({ canEditInSession: true, cesiumAvailable: false }, () => {});

  it('lists every annotate tool the Wall rows do not', () => {
    const ids = new Set(rows.map((row) => row.id));
    assert.deepEqual(PLAIN_WORDS.filter(([id]) => !ids.has(id)).map(([id]) => id), []);
  });

  it('finds each by plain words', () => {
    for (const [id, query] of PLAIN_WORDS) {
      const row = rows.find((r) => r.id === id);
      assert.ok(row, id);
      assert.ok(rankCommand(row, query) > 0, `"${query}" does not find ${id}`);
    }
  });
});
