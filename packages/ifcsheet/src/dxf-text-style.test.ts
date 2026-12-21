/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/** DXF audit item 6: one named STYLE per face the text is set in, every TEXT pointing at its own, the dimensions' figures at Inter. */
import { describe, expect, it } from 'vitest';
import { DxfR2000 } from './dxf-r2000.js';

type Rec = { type: string; codes: [string, string][] };

function records(dxf: string): Rec[] {
  const lines = dxf.split(/\r?\n/), out: Rec[] = [];
  for (let i = 0; i + 1 < lines.length; i += 2) {
    const code = lines[i].trim(), value = lines[i + 1];
    if (code === '0') out.push({ type: value, codes: [] });
    else out[out.length - 1]?.codes.push([code, value]);
  }
  return out;
}
const value = (r: Rec, code: string) => r.codes.find(([c]) => c === code)?.[1];

function written(draw: (w: DxfR2000) => void) {
  const w = new DxfR2000();
  draw(w);
  const all = records(new TextDecoder('latin1').decode(w.bytes('test')));
  const styles = all.filter((r) => r.type === 'STYLE');
  return { all, styles, names: styles.map((r) => value(r, '2')), texts: all.filter((r) => r.type === 'TEXT') };
}

describe('text styles in a DXF (DXF audit item 6)', () => {
  it('writes one STYLE per face, with its font file and family, and every TEXT names one', () => {
    const { styles, names, texts } = written((w) => {
      w.text({ x: 0, y: 0 }, 'Plan', 2.5, 'A');
      w.text({ x: 0, y: 5 }, 'Room', 2.5, 'A');
      w.text({ x: 0, y: 10 }, 'Mark', 2.5, 'A', { face: { font: 'serif' } });
      w.text({ x: 0, y: 15 }, 'Note', 2.5, 'A', { face: { font: 'serif', italic: true } });
      w.text({ x: 0, y: 20 }, 'Code', 2.5, 'A', { face: { font: 'mono' } });
    });
    expect(names).toEqual(['Standard', 'Inter', 'Times New Roman', 'Times New Roman Italic', 'Courier New']);
    const file = (name: string) => value(styles.find((r) => value(r, '2') === name)!, '3');
    expect([file('Inter'), file('Times New Roman'), file('Times New Roman Italic'), file('Courier New')]).toEqual(['Inter.ttf', 'times.ttf', 'timesi.ttf', 'cour.ttf']);
    // The family AutoCAD picks the TrueType face by, and the italic flag, in the ACAD XDATA.
    const italic = styles.find((r) => value(r, '2') === 'Times New Roman Italic')!;
    expect([value(italic, '1001'), value(italic, '1000'), value(italic, '1071')]).toEqual(['ACAD', 'Times New Roman', '16777216']);
    expect(texts.map((t) => value(t, '7'))).toEqual(['Inter', 'Inter', 'Times New Roman', 'Times New Roman Italic', 'Courier New']);
    // Each style's handle is unique in the file.
    const handles = styles.map((r) => value(r, '5'));
    expect(new Set(handles).size).toBe(handles.length);
  });

  it('sets a dimension\'s figure in Inter: its DIMSTYLE\'s text style (340) is the Inter STYLE', () => {
    const { all, styles } = written((w) =>
      w.dimension({ a: { x: 0, y: 0 }, b: { x: 30, y: 0 }, from: { x: 0, y: 5 }, to: { x: 30, y: 5 }, text: { x: 15, y: 6 }, aligned: true },
        { textHeight: 1.8, arrowSize: 1.5, tick: true, extGap: 1, extOver: 1, above: true }, '30.00', 'DIMS', undefined,
        () => {}));
    const dimstyle = all.find((r) => r.type === 'DIMSTYLE' && value(r, '2')?.startsWith('IFCSHEET'))!;
    const inter = styles.find((r) => value(r, '2') === 'Inter')!;
    expect(value(dimstyle, '340')).toBe(value(inter, '5'));
  });
});
