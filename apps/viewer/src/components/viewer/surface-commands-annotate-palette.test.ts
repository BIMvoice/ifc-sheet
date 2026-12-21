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
import { afterEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { buildCommandPaletteCommands } from './commandPaletteCommands.js';
import { rankCommand } from './commandPaletteSearch.js';
import { registerSheetDrawingStart } from '@/drafting/drawing-in-front';

/** Each tool, and a plain query that must find it. */
const PLAIN_WORDS: ReadonlyArray<readonly [string, string]> = [
  ['annotate:select-similar', 'select similar'],
  ['annotate:match-properties', 'match properties'],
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
  ['annotate:ceiling-tags', 'ceiling height'],
  ['annotate:line-pen', 'line pen'],
  ['annotate:mirror', 'mirror'],
  ['annotate:load-pattern', 'load pattern'],
];

describe('annotate tools in the palette (UX principles, "Ask for what you want")', () => {
  // The palette's whole list, as CommandPalette builds it: a row registered for the palette but dropped while the list is put together is not in the palette (it was, for every annotate row, until 2026-12-17).
  const rows = buildCommandPaletteCommands({
    execute: () => {}, recentFiles: [], cachedNames: { current: new Set() }, extensionCommands: [], extensionHost: null,
    canEditInSession: true, cesiumAvailable: false, activateRightPanel: () => {}, activateBottomPanel: () => {},
    runExport: () => {}, extensionExporters: [], sheets: [],
  });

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

  let unregister: (() => void) | null = null;
  afterEach(() => { unregister?.(); unregister = null; });

  it('starts the tool on the drawing in front of a sheet stepped into on the Wall', () => {
    // On the Wall a stepped-in sheet is no document tab, so a check for a drawing tab alone refused every tool there (found 2026-12-17).
    const started: string[] = [];
    unregister = registerSheetDrawingStart((command) => { started.push(command); return true; });
    for (const id of ['annotate:dim-linear', 'annotate:axis', 'annotate:match-properties', 'annotate:ceiling-tags', 'annotate:line-pen', 'annotate:mirror']) {
      const row = rows.find((r) => r.id === id);
      assert.ok(row, id);
      row.action();
    }
    assert.deepEqual(started, ['dimlinear', 'axis', 'matchprop', 'ceiltag', 'linestyle', 'mirror']);
  });
});
