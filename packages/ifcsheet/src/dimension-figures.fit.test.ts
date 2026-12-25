/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * #964: a figure that fits between its two extension lines stays on its line. Its width is the one the PDF prints, read here
 * from the font file itself (jsPDF), and "fits" is 0.3 mm of paper to the axis of each extension line. A figure was measured as
 * metres with two decimals whatever it prints ("600" as "0.60") and asked for 0.73 mm at each side.
 */

import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { jsPDF } from 'jspdf';
import { beforeAll, describe, expect, it } from 'vitest';
import { ALL_CHOICES } from './annotate/choices.js';
import { annotateSetHeadless } from './annotate/headless.js';
import { generateDefaultSet } from './default-set.js';
import { dimensionDrafts } from './dimall/apply.js';
import { printedFigureWidth, tableMeasure } from './dimall/measure.js';
import type { PlannedString } from './dimall/types.js';
import { dimensionLayout } from './dimension-figure.js';
import { formatDimension } from './draft-look.js';
import { DEFAULT_DIM_STYLE } from './draft-styles.js';
import type { AnnotationShape, DraftEntity, Pt } from './draft-types.js';
import { figureUp } from './figure-layout.js';
import { openModel, type OpenedModel } from './headless.js';
import { styleBookOf } from './style-fit.js';
import type { SheetLocale } from './units-and-numbers.js';

const at = (path: string) => fileURLToPath(new URL(path, import.meta.url));
const BLOC = at('../../../apps/viewer/public/samples/bloc-p4.ifc');
const missing = !existsSync(at('../../wasm/pkg/ifc-lite_bg.wasm')) ? 'wasm bundle not built: run `pnpm build:wasm:fetch`' : null;
if (missing) console.warn(`[ifcsheet] skipping the figures that fit test: ${missing}`);

type Dim = Extract<AnnotationShape, { type: 'dimension' }>;
const METRES: SheetLocale = 'en';
const MILLIMETRES: SheetLocale = { locale: 'en', lengthUnit: 'mm', decimals: { length: 0 } };
const label = (locale: SheetLocale, metres: number) => formatDimension(locale, metres, DEFAULT_DIM_STYLE);

const TEXT_MM = 2.5;
const doc = new jsPDF({ unit: 'mm' });
doc.addFileToVFS('Inter.ttf', readFileSync(at('../fonts/Inter-Regular.ttf')).toString('binary'));
doc.addFont('Inter.ttf', 'Inter', 'normal', undefined, 'Identity-H');
doc.setFont('Inter', 'normal');
doc.setFontSize((TEXT_MM * 72) / 25.4);
/** The width of a figure on the printed paper, mm. */
const printedMm = (text: string) => doc.getTextWidth(text);
const fits = (locale: SheetLocale, metres: number, scale: number) => (metres * 1000) / scale >= printedMm(label(locale, metres)) + 0.6;

/** Whether a dimension's figure is on its dimension line, between its extension lines. */
function onItsLine(d: Dim): boolean {
  if (!d.textAt) return true;
  const len = Math.hypot(d.b.x - d.a.x, d.b.y - d.a.y);
  const u = { x: (d.b.x - d.a.x) / len, y: (d.b.y - d.a.y) / len };
  const dx = d.textAt.x - d.at.x, dy = d.textAt.y - d.at.y;
  return Math.abs(dy * u.x - dx * u.y) < 1e-6 && Math.abs(dx * u.x + dy * u.y) < len / 2;
}

describe('a figure and the width of its span', () => {
  /** Whether DIMALL leaves the figure of a span of `metres`, between two long ones, on its line. */
  const stays = (metres: number, locale: SheetLocale, scale: number): boolean => {
    const unit = scale / 1000;
    const points = [0, 10, 10 + metres, 20 + metres].map((x): Pt => ({ x, y: 0 }));
    const string: PlannedString = { key: 'inner:0,-1@0.00', kind: 'inner', along: { x: 1, y: 0 }, outward: { x: 0, y: -1 }, points, offset: 20 * unit, measures: [null, null, null] };
    const plan = { strings: [string], skippedFacades: 0, droppedStrings: 0, droppedOpenings: 0, angle: 0, outline: [] };
    let n = 0;
    const drafts = dimensionDrafts(plan, {
      viewId: 'v', layerId: 'l', textHeight: TEXT_MM * unit, textStyle: 'standard', dimStyle: 'standard', newId: () => `d${n++}`,
      book: styleBookOf(undefined, undefined), paperUnit: unit, locale, reader: { sectionLink: () => null, measure: tableMeasure },
    }, []);
    return onItsLine(drafts[1].shape as Dim);
  };

  it.each([
    ['1:100 mm', MILLIMETRES, 100, [600, 550], [400, 200]],
    ['1:50 mm', MILLIMETRES, 50, [600, 400, 300, 270], [250, 200]],
    ['1:100 m', METRES, 100, [650, 620], [600, 400, 200]],
    ['1:50 m', METRES, 50, [600, 400, 310], [300, 200]],
  ] as const)('%s: the ones that fit stay, the ones that do not are moved', (_, locale, scale, kept, moved) => {
    expect([...kept, ...moved].map((mm) => [mm, stays(mm / 1000, locale, scale)])).toEqual([...kept.map((mm) => [mm, true]), ...moved.map((mm) => [mm, false])]);
  });

  it.each([['mm', MILLIMETRES], ['m', METRES]] as const)('every centimetre from 0.10 to 1.20 m, in %s, is decided by the printed width', (_, locale) => {
    for (const scale of [50, 100]) for (let cm = 10; cm <= 120; cm++) {
      const spare = (cm * 10) / scale - printedMm(label(locale, cm / 100)) - 0.6;
      // Within a hundredth of a millimetre of the limit either is right.
      if (Math.abs(spare) > 0.01) expect([scale, cm, stays(cm / 100, locale, scale)]).toEqual([scale, cm, spare > 0]);
    }
  });

  it('a text style set bold is measured bold', () => {
    const bold = { id: 'standard', name: 'Standard', height: TEXT_MM, font: 'sans' as const, italic: false };
    const width = (b: boolean) => printedFigureWidth(tableMeasure, styleBookOf([{ ...bold, bold: b }], undefined), 'standard', MILLIMETRES)(0.6, 1);
    expect(width(true)).toBeGreaterThan(width(false));
  });
});

interface Box { x0: number; y0: number; x1: number; y1: number }
const boxOf = (pts: readonly Pt[]): Box => ({ x0: Math.min(...pts.map((p) => p.x)), y0: Math.min(...pts.map((p) => p.y)), x1: Math.max(...pts.map((p) => p.x)), y1: Math.max(...pts.map((p) => p.y)) });
const meet = (a: Box, b: Box): boolean => Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0) > -1e-9 && Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0) > -1e-9;

/** A dimension's figure as the PDF prints it (0.8 mm off its line, 0.72 of its height tall) and its three lines: all run along the axes on bloc-p4. */
function printed(d: DraftEntity, locale: SheetLocale, scale: number): { figure: Box; lines: Box[]; leader: Pt[]; what: string } {
  const shape = d.shape as Dim, mm = scale / 1000;
  const l = dimensionLayout(shape, { extGap: mm, extOver: 1.5 * mm, format: (m) => label(locale, m) }, { up: -1, right: 1 });
  const along = { x: Math.cos(l.textAngle), y: Math.sin(l.textAngle) }, up = figureUp(along, -1, 1);
  const w = (printedMm(l.label) / 2) * mm;
  const c = (s: number, t: number): Pt => ({ x: l.textAt.x + along.x * s + up.x * t, y: l.textAt.y + along.y * s + up.y * t });
  const leader = l.lines.slice(3).flatMap(({ a, b }) => Array.from({ length: 99 }, (_, k): Pt => ({ x: a.x + ((b.x - a.x) * (k + 1)) / 100, y: a.y + ((b.y - a.y) * (k + 1)) / 100 })));
  return { figure: boxOf([c(-w, 0.8 * mm), c(w, 0.8 * mm), c(-w, 2.6 * mm), c(w, 2.6 * mm)]), lines: l.lines.slice(0, 3).map((s) => boxOf([s.a, s.b])), leader, what: `${l.label} of ${String(d.params.dimAll)}` };
}

describe.skipIf(missing !== null)('the figures of the annotated plans of bloc-p4', () => {
  let model: OpenedModel;
  beforeAll(async () => {
    model = await openModel(new Uint8Array(readFileSync(BLOC)));
  }, 300_000);

  // Off their line before #964: 250, 250, 403, 403. Leaders that ran through a figure: 0, 0, 10, 10, and none since the plaster has no figures.
  // Off their line 240, 240, 401 and 391 until the plaster on the walls had no figures of its own (`coats.ts`).
  it.each([
    ['1:50 m', METRES, 50, 110, 0], ['1:50 mm', MILLIMETRES, 50, 110, 0], ['1:100 m', METRES, 100, 279, 0], ['1:100 mm', MILLIMETRES, 100, 269, 0],
  ] as const)('%s: no figure that fits is off its line, and none lies on another figure or line', async (_, locale, scale, moved, through) => {
    const set = generateDefaultSet(model, {})!;
    const document = { ...set.document, views: set.document.views.map((v) => (v.kind === 'plan' ? { ...v, scale } : v)) };
    const done = await annotateSetHeadless({ model, set: { ...set, document }, choices: ALL_CHOICES, locale });
    const plans = new Set(document.views.filter((v) => v.kind === 'plan').map((v) => v.id));
    const strings = done.all.filter((d) => plans.has(d.viewId) && d.shape.type === 'dimension' && !String(d.params.dimAll).startsWith('room:'));
    const off = strings.map((d) => d.shape as Dim).filter((d) => !onItsLine(d));
    const length = (d: Dim) => Math.hypot(d.b.x - d.a.x, d.b.y - d.a.y);
    expect(off.filter((d) => fits(locale, length(d), scale)).map((d) => label(locale, length(d)))).toEqual([]);
    expect(off).toHaveLength(moved);

    const hits: string[] = [];
    let led = 0;
    for (const v of document.views) {
      const all = strings.filter((d) => d.viewId === v.id).map((d) => printed(d, locale, scale));
      all.forEach((p, i) => {
        if (p.leader.some((c) => all.some((q) => q !== p && meet({ x0: c.x, x1: c.x, y0: c.y, y1: c.y }, q.figure)))) led++;
        for (const q of all.slice(i + 1)) if (meet(p.figure, q.figure)) hits.push(`${p.what} on ${q.what}`);
        for (const q of all) for (const line of q.lines) if (meet(p.figure, line)) hits.push(`${p.what} on a line of ${q.what}`);
      });
    }
    expect(hits).toEqual([]);
    expect(led).toBe(through);
  }, 120_000);
});
