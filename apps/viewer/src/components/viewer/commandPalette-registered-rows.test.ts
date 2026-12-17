/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Every row registered for the palette in the shared command table reaches the palette. The palette is put together
 * by id prefix in `commandPaletteCommandsCore.ts` / `commandPaletteCommandsPanels.ts`, and a row whose prefix no builder
 * takes was dropped without a word: every `annotate:` row until #1101, and the interior elevations of a room
 * (`context:interior-elevations`) until this test. The only rows left out on purpose are the schedule rows, which wait
 * for the analysis panel.
 */

import '@/test/setup-dom.js';
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { buildCommandPaletteCommands } from './commandPaletteCommands.js';
import { paletteSurfaceCommands } from './surface-commands.js';

const GATED = /^schedule:/;

describe('the palette and its shared command table', () => {
  it('shows every row registered for the palette, except the schedule rows the analysis panel gates', () => {
    const state = { canEditInSession: true, cesiumAvailable: true };
    const registered = paletteSurfaceCommands(state, () => {}).map((c) => c.id).filter((id) => !GATED.test(id));
    const shown = new Set(buildCommandPaletteCommands({
      execute: () => {}, recentFiles: [], cachedNames: { current: new Set() }, extensionCommands: [], extensionHost: null,
      ...state, activateRightPanel: () => {}, activateBottomPanel: () => {}, runExport: () => {}, extensionExporters: [], sheets: [],
    }).map((c) => c.id));
    assert.deepEqual(registered.filter((id) => !shown.has(id)), []);
  });
});
