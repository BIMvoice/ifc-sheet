/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */


import type { PenSpec } from './dxf-r2000.js';
import type { DxfTextFace } from './dxf-text-style.js';

/** What a DXF text is set with, besides where, what and how high: its turn, alignment, pen and face (absent: the sheet's Inter). */
export interface DxfTextOptions { rotationDeg?: number; align?: 'left' | 'center' | 'right'; pen?: PenSpec; face?: DxfTextFace }

/**
 * An attribute tag as CAD takes one (upper case, no spaces: `Sheet number` is `SHEET_NUMBER`), made unique among `taken` with `_2`, `_3`
 * (a block's two cells reading one field, or a value wrapped onto a second line).
 */
export function uniqueTag(tag: string, taken: readonly string[]): string {
  const base = tag.toUpperCase().replace(/[^A-Z0-9_-]+/g, '_').replace(/^_+|_+$/g, '') || 'FIELD';
  let own = base;
  for (let n = 2; taken.includes(own); n++) own = `${base}_${n}`;
  return own;
}
