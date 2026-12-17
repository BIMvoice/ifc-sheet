/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The drafting layer the derived cross-reference marks stand on (#619): a plan's section lines, their ends, arrows and letters, the
 * "1 / A-301" references and the elevation marks. They are made fresh each time a sheet is drawn, never stored, so the layer is not in
 * the project's layer table unless the app put it there for the section symbols it stores when it lays out a set: every reader that maps a
 * draft's `layerId` to its layer adds it (`withReferenceLayer`), the project's own copy winning. Its name is the DXF
 * layer by pen, and the element layer standard's `A-ANNO-SYMB` rule matches it (`dxf-export-options.ts`). Before, the marks were on the
 * drafting layer "0" and so on DXF layer 0, with nothing to tell them from any other undrafted line (milestone 1 outcome check).
 */

import type { DraftLayer } from '../draft-types.js';

export const REFERENCE_LAYER: Readonly<DraftLayer> = { id: 'xref', name: 'REFERENCES', color: '#000000', visible: true, locked: false };

/** A project's drafting layers with the reference marks' layer ahead of them, so a project layer of the same id still wins in a map by id. */
export function withReferenceLayer(layers: readonly DraftLayer[]): DraftLayer[] {
  return [REFERENCE_LAYER, ...layers];
}
