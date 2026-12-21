/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * A DXF's text styles (DXF audit item 6): one named STYLE per face the sheet sets text in, each naming its TrueType file and family, so a
 * CAD program shows the sheet's fonts and a user restyles all text of one face at once. The sheet's own text is Inter; a project's
 * "Tables" style sets the tables in sans, serif or mono, which the PDF prints in Helvetica, Times and Courier, so the DXF names their
 * usual TrueType twins. A CAD program substitutes a font it lacks.
 */

/** A face: the sheet's Inter, or the sans, serif or mono of a project's "Tables" text style, upright or italic. */
export interface DxfTextFace {
  font: 'inter' | 'sans' | 'serif' | 'mono';
  italic?: boolean;
}

export const INTER: DxfTextFace = { font: 'inter' };

const FACES = {
  inter: { family: 'Inter', file: 'Inter.ttf', italicFile: 'Inter-Italic.ttf' },
  sans: { family: 'Arial', file: 'arial.ttf', italicFile: 'ariali.ttf' },
  serif: { family: 'Times New Roman', file: 'times.ttf', italicFile: 'timesi.ttf' },
  mono: { family: 'Courier New', file: 'cour.ttf', italicFile: 'couri.ttf' },
} as const;

/** The style's name: its family, and " Italic" for the italic. */
export const textStyleName = (face: DxfTextFace): string => `${FACES[face.font].family}${face.italic ? ' Italic' : ''}`;

/** The STYLE record: its font file (code 3), and the family and italic flag AutoCAD reads from the ACAD XDATA to pick the TrueType face. */
export function textStyleRecord(face: DxfTextFace, handle: string, styleTable: string): string[] {
  const f = FACES[face.font];
  return ['0', 'STYLE', '5', handle, '330', styleTable, '100', 'AcDbSymbolTableRecord', '100', 'AcDbTextStyleTableRecord',
    '2', textStyleName(face), '70', '0', '40', '0.0', '41', '1.0', '50', '0.0', '71', '0', '42', '2.5', '3', face.italic ? f.italicFile : f.file, '4', '',
    '1001', 'ACAD', '1000', f.family, '1071', face.italic ? '16777216' : '0'];
}
