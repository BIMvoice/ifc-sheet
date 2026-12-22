/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * A pen's paths written into the PDF page as one string (`pdf-paths.ts`) make the very content stream that jsPDF's own
 * `lines` and `path` calls made, a call a point: every page draws the same operators, numbers, states and order. The
 * reference below is the PDF's drawing before the change, kept here as the measure.
 */

import { inflateSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { exportPdf } from './export.js';
import { strokeRuns } from './pdf-paths.js';
import type { Polyline, SheetGraphic, SheetPen } from './sheet-graphic.js';
import { FILL_HATCH, type SheetFill } from './sheet-colours.js';
import type { SheetStroke } from './sheet-stroke.js';

/** Numbers jsPDF must write in full: thirds, sums that do not add up in binary, negatives, a long tail. */
const seeded = (seed: number) => () => {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return seed / 2 ** 32;
};

const run = (rnd: () => number, n: number, w: number, h: number): Polyline =>
  Array.from({ length: n }, () => ({ x: rnd() * w + 1 / 3, y: rnd() * h - 0.1 - 0.2 }));
const ring = (rnd: () => number, n: number, w: number, h: number): Polyline => {
  const pts = run(rnd, n, w, h);
  return [...pts, pts[0]];
};

const pen = (fields: Partial<SheetPen>): SheetPen => ({ layer: 'SEEN', stroke: '#000000', width: 0.25, fill: null, runs: [], regions: [], ...fields });

/** A sheet that draws every kind of path the PDF writes, on paper of `w` by `h` mm. */
function sheetOf(id: string, w: number, h: number, seed: number): SheetGraphic {
  const rnd = seeded(seed);
  const fills: SheetFill[] = [
    { loops: [ring(rnd, 5, w, h), ring(rnd, 4, w, h)], colour: '#ffcc00' },
    { loops: [ring(rnd, 3, w, h)], colour: '#3366ff', surface: true },
    { loops: [ring(rnd, 6, w, h)], colour: '#aa0000', hatch: { pattern: 'ANSI31', strokes: Array.from({ length: 40 }, () => run(rnd, 2, w, h)), width: FILL_HATCH.pen } },
  ];
  const pens: SheetPen[] = [
    pen({ layer: 'FILL', stroke: null, width: 0, fill: '#c0c0c0', regions: [[ring(rnd, 4, w, h), ring(rnd, 3, w, h)], [ring(rnd, 7, w, h)], []] }),
    pen({ layer: 'HIDDEN', stroke: '#808080', width: 0.18, dash: [1.5, 0.75], runs: Array.from({ length: 30 }, () => run(rnd, 3, w, h)) }),
    // A run of one point draws nothing; a long pen is handed to jsPDF in more than one string.
    pen({ layer: 'SEEN', width: 0.25, runs: [run(rnd, 1, w, h), ...Array.from({ length: 9000 }, () => run(rnd, 2, w, h))] }),
    pen({ layer: 'CUT', stroke: '#101010', width: 0.5, runs: [ring(rnd, 12, w, h), run(rnd, 40, w, h)] }),
  ];
  const strokes: SheetStroke[] = [
    { colour: '#ff0000', width: 0.35, dash: [2, 1], runs: [run(rnd, 4, w, h)], opacity: 0.5 },
    { colour: '#00ff00', width: 0.1, runs: [run(rnd, 1, w, h), run(rnd, 2, w, h)], round: true },
    { colour: '#0000ff', width: 0, fill: true, region: true, runs: [ring(rnd, 4, w, h), ring(rnd, 3, w, h), run(rnd, 2, w, h)], opacity: 0.3 },
    { colour: '#ff00ff', width: 0, fill: true, runs: [ring(rnd, 3, w, h), run(rnd, 2, w, h), ring(rnd, 5, w, h)] },
    { colour: '#00ffff', width: 0, fill: true, region: true, runs: [run(rnd, 2, w, h)] },
  ];
  return {
    sheetId: id, number: id.toUpperCase(), name: id, paper: { w, h },
    frame: [ring(rnd, 4, w, h)], fills, cut: [], lines: [], pens,
    symbols: { strokes: [run(rnd, 3, w, h)], solids: [ring(rnd, 3, w, h), ring(rnd, 3, w, h)] },
    marks: [run(rnd, 5, w, h)], strokes, texts: [], images: [], underlays: [], viewports: [],
  };
}

/** The PDF's vector drawing as it was written before the change, a jsPDF call a point (the text, images and underlays left out). */
async function referencePdf(sheets: readonly SheetGraphic[]): Promise<Uint8Array> {
  const { jsPDF } = await import('jspdf');
  const page = (s: SheetGraphic): { format: number[]; orientation: 'landscape' | 'portrait' } => ({ format: [s.paper.w, s.paper.h], orientation: s.paper.w > s.paper.h ? 'landscape' : 'portrait' });
  const doc = new jsPDF({ unit: 'mm', ...page(sheets[0]), compress: true });
  const opacity = (value: number) => {
    const State = doc.GState as unknown as new (parameters: Record<string, number>) => Parameters<import('jspdf').jsPDF['setGState']>[0];
    doc.setGState(new State({ opacity: value, 'stroke-opacity': value }));
  };
  const ops = (pts: Polyline) => [{ op: 'm', c: [pts[0].x, pts[0].y] }, ...pts.slice(1, -1).map((p) => ({ op: 'l', c: [p.x, p.y] })), { op: 'h' }];
  sheets.forEach((sheet, i) => {
    if (i > 0) doc.addPage(page(sheet).format, page(sheet).orientation);
    const stroke = (polylines: readonly Polyline[], width: number) => {
      doc.setLineWidth(width);
      for (const pts of polylines) {
        if (pts.length < 2) continue;
        const deltas = pts.slice(1).map((p, j) => [p.x - pts[j].x, p.y - pts[j].y]);
        doc.lines(deltas, pts[0].x, pts[0].y, [1, 1], 'S', false);
      }
    };
    for (const fill of sheet.fills) {
      const path = fill.loops.flatMap(ops);
      doc.setFillColor(fill.colour);
      if (fill.surface) {
        doc.setDrawColor(fill.colour);
        doc.setLineWidth(0.1);
        doc.path(path).fillStroke();
      } else doc.path(path).fillEvenOdd();
      if (fill.hatch) {
        doc.setDrawColor(FILL_HATCH.ink);
        stroke(fill.hatch.strokes, fill.hatch.width);
      }
    }
    for (const p of sheet.pens) {
      if (p.fill) {
        doc.setFillColor(p.fill);
        for (const region of p.regions) doc.path(region.flatMap(ops)).fillEvenOdd();
        continue;
      }
      doc.setDrawColor(p.stroke ?? '#000000');
      doc.setLineDashPattern(p.dash ? [...p.dash] : [], 0);
      stroke(p.runs, p.width);
    }
    doc.setLineDashPattern([], 0);
    doc.setDrawColor('#000000');
    stroke(sheet.frame, 0.5);
    stroke(sheet.marks, 0.18);
    for (const s of sheet.strokes ?? []) {
      if (s.opacity !== undefined) opacity(s.opacity);
      if (s.fill) {
        doc.setFillColor(s.colour);
        const closed = s.runs.filter((r) => r.length > 2).map(ops);
        if (s.region) { if (closed.length) doc.path(closed.flat()).fillEvenOdd(); } else for (const o of closed) doc.path(o).fill();
      } else {
        doc.setDrawColor(s.colour);
        doc.setLineDashPattern(s.dash ? [...s.dash] : [], 0);
        if (s.round) doc.setLineCap('round');
        stroke(s.runs, s.width);
        if (s.round) doc.setLineCap('butt');
      }
      if (s.opacity !== undefined) opacity(1);
    }
    doc.setLineDashPattern([], 0);
    doc.setDrawColor('#000000');
    doc.setFillColor('#000000');
    for (const pts of sheet.symbols.solids) doc.path(ops(pts)).fill();
    stroke(sheet.symbols.strokes, 0.25);
  });
  return new Uint8Array(doc.output('arraybuffer'));
}

/** Each page's content stream, inflated, in page order (found through the pages' `/Contents`). */
const pageContents = (pdf: Uint8Array): string[] => {
  const text = Buffer.from(pdf).toString('latin1');
  return [...text.matchAll(/\/Contents (\d+) 0 R/g)].map(([, id]) => {
    const obj = text.indexOf(`\n${id} 0 obj`);
    if (obj < 0) throw new Error(`object ${id} is not in the PDF`);
    const start = text.indexOf('stream\n', obj) + 'stream\n'.length;
    const body = Buffer.from(text.slice(start, text.indexOf('endstream', start)), 'latin1');
    return inflateSync(body).toString('latin1');
  });
};

describe('a pen drawn into the PDF as one string', () => {
  it('writes every page with the same operators, numbers, graphics states and order as a jsPDF call a point', async () => {
    // Two papers, so the y flip follows each page's own height.
    const sheets = [sheetOf('a3', 420, 297, 7), sheetOf('a1', 594, 841, 11)];
    const got = pageContents(await exportPdf(sheets));
    const want = pageContents(await referencePdf(sheets));
    expect(got).toHaveLength(2);
    expect(want).toHaveLength(2);
    // The drawing is there at all: the long pen alone strokes 9000 runs on each page.
    for (const page of got) expect(page.split('\nS\n').length).toBeGreaterThan(9000);
    got.forEach((page, i) => expect(page === want[i], `page ${i + 1} differs from jsPDF's own calls`).toBe(true));
  });

  it('hands jsPDF a few strings for a long pen, not one a point', async () => {
    const { jsPDF } = await import('jspdf');
    const doc = new jsPDF({ unit: 'mm', format: [420, 297], orientation: 'landscape' });
    const pages = doc.internal.pages as unknown as string[][];
    const before = pages[1].length;
    const rnd = seeded(3);
    // 10,000 two-point runs: 30,000 operators, which `lines` held as 30,000 strings.
    strokeRuns(doc, Array.from({ length: 10000 }, () => run(rnd, 2, 420, 297)));
    const added = pages[1].slice(before);
    expect(added.length).toBeLessThanOrEqual(4);
    expect(added.join('\n').split('\n')).toHaveLength(30000);
  });

  // Review of the direct PDF lines (2026-12-21): an infinity was written as the text `Infinity`, which no reader can draw.
  it('refuses a point that is not a finite number rather than writing it into the page', async () => {
    const { jsPDF } = await import('jspdf');
    const doc = new jsPDF({ unit: 'mm', format: [420, 297], orientation: 'landscape' });
    for (const bad of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      expect(() => strokeRuns(doc, [[{ x: 0, y: 0 }, { x: bad, y: 1 }]])).toThrow(/finite/);
    }
  });
});
