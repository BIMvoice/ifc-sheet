/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The DXF files a sheet is written as. On paper, one: the sheet. In model units (a CAD working file, #831), one per view: each view is
 * written at its own model coordinates, so two storeys' plans in one file lay one on the other (the DXF audit of 2026-12-18 found FZK's
 * ground floor and attic at the same x and y). A sheet with one view keeps its one file and its name.
 */

import { isModelUnits } from './dxf-export-options.js';
import type { SheetGraphic } from './sheet-graphic.js';
import { sheetGraphicToDxf, type SheetDxfOptions } from './sheet-dxf.js';
import { dxfName } from './sheet-file-name.js';

export interface SheetDxfFile {
  fileName: string;
  /** The view a working file holds; absent: the whole sheet. */
  viewId?: string;
  data: Uint8Array;
}

/** The views a sheet's working file draws, in the order their pens come. */
export function modelViewIds(sheet: SheetGraphic): string[] {
  return [...new Set(sheet.pens.filter((p) => p.frame && p.viewId !== undefined).map((p) => p.viewId as string))];
}

/**
 * The files of `sheet`, named from its number (`dxfName`, `used` keeps the names of one set apart): `A-101.dxf`, or in model units with
 * several views `A-101_Erdgeschoss.dxf`, `A-101_Dachgeschoss.dxf` by the view's name (`viewName`; its id when it has none).
 */
export function sheetDxfFiles(sheet: SheetGraphic, options: SheetDxfOptions, used: Set<string>, viewName: (viewId: string) => string | undefined): SheetDxfFile[] {
  const views = isModelUnits(options.units) ? modelViewIds(sheet) : [];
  if (views.length <= 1) return [{ fileName: dxfName(sheet.number, used), data: sheetGraphicToDxf(sheet, options) }];
  return views.map((viewId) => ({ fileName: dxfName(`${sheet.number} ${viewName(viewId) ?? viewId}`, used), viewId, data: sheetGraphicToDxf(sheet, { ...options, viewId }) }));
}
