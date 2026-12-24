/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The issued PDF: one page per sheet at the sheet's own paper size (the
 * drawing list first, when asked), a bookmark per page ("A-101 Ground floor
 * plan", in set order) and the layers of each sheet as PDF layers. A sheet is
 * drawn one layer run at a time (`pdf-layers.ts`), each run inside its layer's
 * optional-content marks (`pdf-ocg.ts`), so the page looks as the whole SVG
 * drawn at once and a reader can switch the layers. A run of line work (the
 * pens of the model drawing, drafted lines) is written straight into the page
 * (`pdf-direct.ts`); text, images and the rest go through svg2pdf. A page is
 * compressed as soon as it is finished (`pdf-streams.ts`), and the page answers
 * between a sheet's layer runs and between the slices of a compression. At each
 * of those turns a Cancel (`PdfOptions.signal`) ends the work with an
 * `AbortError`: no bytes are returned, so there is no file to save.
 */

import type { jsPDF } from 'jspdf';
import { pacOpisTexts, PAC_OPIS_PAPER, type PacOpis } from '@bimvoice/ifcsheet';
import { paperOf } from '@/project/sheets';
import type { ProjectSheet } from '@/project/types';
import type { IssuePlan } from './plan';
import { changeCell, listsChanges, paperText, type ListLabels } from './output';
import { archival } from './pdf-archival';
import { embedFonts, FALLBACK_FAMILY, FONT_FAMILY, missingGlyphs, useEmbeddedFont, type FontLoader } from './pdf-fonts';
import { pdfFileId, pdfPageFormat, pdfText, trueSizePage } from '@bimvoice/ifcsheet/pdf-paths';
import { lineWork, type LineWork } from './pdf-direct';
import { pageLinks, referenceLinks, type PageLinks, type SheetLink } from './pdf-links';
import { layerRuns, type LayerGroup, type LayerRef } from './pdf-layers';
import { optionalContent, type LayerName, type OptionalContent } from './pdf-ocg';
import { pageStreams, type StreamFilters } from './pdf-streams';
import { alignByTextLength, lendEmbeddedFont } from './pdf-text-width';
import { breather, pageTurn, phase, stopIfAborted, stoppable, type Turn } from './turns';

export interface PdfLabels extends ListLabels {
  /** Before the status the set goes out with, on the list page. */
  status: string;
  /** Headings of the layers panel. */
  groups: Record<LayerGroup, string>;
  /** Names of the sheet's own and the generated drawing's layers, by role tag; a tag without a name is listed as it is. */
  roles: Record<string, string>;
  /** Prefix of a drafting layer's name: "Drafting: Walls". */
  drafting: string;
}

export interface PdfOptions {
  /** Write the archival metadata (`pdf-archival.ts`; not a PDF/A file, and the file does not claim to be one). */
  archival?: boolean;
  /** The permit project's opis (`pacOpis`): drawn as the first page, before the sheets (#364). The engine lays it out, as the command line's PDF does. */
  opis?: PacOpis;
  /** The creation date; now when omitted. */
  created?: Date;
  /**
   * The file's identifier (`/ID`), 32 hexadecimal digits; a random one when omitted. With `created`, the only bytes that
   * differ between two PDFs of the same issue: given both, the file is the same byte for byte.
   */
  fileId?: string;
  /** How the embedded font files are read (the browser fetches them from `public/fonts/`). */
  loadFont?: FontLoader;
  /** Told what the PDF could not write as asked; the PDF is made anyway. */
  onWarning?: (warning: PdfWarning) => void;
  /**
   * Stops the PDF: read at every turn of the event loop (before each sheet, between a sheet's layer runs, between the
   * slices of a compression, and around writing the file). The promise then rejects with an `AbortError`.
   */
  signal?: AbortSignal;
  /** How the page is given a turn; the event loop's (`pageTurn`) when omitted. */
  turn?: Turn;
}

/** What the PDF could not write as asked: no embedded font, text moved to it, or letters it has no glyph for. */
export type PdfWarning =
  | { key: 'issue.msg.fontMissing'; params: Record<string, never> }
  | { key: 'issue.msg.fontReplaced'; params: Record<string, never> }
  | { key: 'issue.msg.missingGlyphs'; params: { chars: string } };

/** How many of the missing characters are quoted in the warning. */
const QUOTED_GLYPHS = 12;

const LIST_ROW_MM = 7;
/** From one line of a wrapped cell to the next: the list's 10 pt at jsPDF's line height of 1.15. */
const LIST_LINE_MM = 4.06;

/** The marks the PDF step leaves on the browser's performance timeline, so its time can be read from outside (`tests/e2e/issue-pdf-measure.e2e.spec.ts`). */
const PDF_MARKS = { start: 'ifcsheet:issue-pdf:start', end: 'ifcsheet:issue-pdf:end' } as const;
const mark = (name: string) => {
  if (typeof performance !== 'undefined' && typeof performance.mark === 'function') performance.mark(name);
};

export function layerName(layer: LayerRef, labels: Pick<PdfLabels, 'groups' | 'roles' | 'drafting'>): LayerName {
  const group = labels.groups[layer.group];
  return { group, name: layer.group === 'drafting' ? `${labels.drafting}: ${layer.key}` : (labels.roles[layer.key] ?? layer.key) };
}

/** The permit project's opis page: the engine's texts (`pacOpisTexts`), the same the command line's submission PDF draws. */
function opisPage(doc: jsPDF, opis: PacOpis, family: string): void {
  doc.setFont(family, 'normal');
  for (const t of pacOpisTexts(opis)) {
    doc.setFontSize((t.size / 25.4) * 72);
    doc.text(t.text, t.at.x, t.at.y, { align: t.align ?? 'left' });
  }
}

function listPage(doc: jsPDF, plan: IssuePlan, projectName: string, labels: PdfLabels, family: string, links: PageLinks, issued: ReadonlySet<string>): void {
  const change = listsChanges(plan, labels) ? labels.change : undefined;
  const head = [labels.sheet, labels.sheetTitle, labels.scale, labels.paper, labels.revision, ...(change ? [change.change] : [])];
  const cols = change ? [18, 50, 22, 30, 20, 30] : [20, 60, 25, 35, 30];
  const rows = plan.sheets.map(({ row }) => [row.number, row.title, row.scale, paperText(row, labels), row.revision, ...(change ? [changeCell(plan, row.number, change)] : [])]);
  if (change) for (const r of plan.changes.removed) rows.push([r.number, r.title, '', '', '', change.removed]);
  doc.setFont(family, 'bold');
  doc.setFontSize(18);
  doc.text(labels.title, 20, 28);
  doc.setFont(family, 'normal');
  doc.setFontSize(11);
  doc.text([projectName, `${labels.issue}: ${plan.name}`, `${labels.date}: ${plan.date}`, ...(plan.status ? [`${labels.status}: ${plan.status}`] : [])], 20, 38);
  /** The row's cells in lines of their columns, and how far its last line is below its first; a long title takes the lines it needs. */
  const wrapped = (cells: string[], bold: boolean): { lines: string[][]; below: number } => {
    doc.setFont(family, bold ? 'bold' : 'normal');
    doc.setFontSize(10);
    const lines = cells.map((c, i): string[] => doc.splitTextToSize(c, cols[i] - 2));
    return { lines, below: (Math.max(1, ...lines.map((l) => l.length)) - 1) * LIST_LINE_MM };
  };
  const draw = ({ lines, below }: ReturnType<typeof wrapped>, y: number) => {
    let x = 20;
    lines.forEach((cell, i) => {
      cell.forEach((line, n) => doc.text(line, x, y + n * LIST_LINE_MM));
      x += cols[i];
    });
    doc.setLineWidth(0.2);
    doc.line(20, y + below + 2, 190, y + below + 2);
  };
  let y = 62;
  const header = wrapped(head, true);
  draw(header, y);
  y += header.below;
  for (const [i, r] of rows.entries()) {
    const row = wrapped(r, false);
    y += LIST_ROW_MM;
    if (y + row.below > 280) {
      doc.addPage('a4', 'portrait');
      y = 28;
    }
    draw(row, y);
    // The rows after the sheets are those of removed ones.
    const sheetId = plan.sheets[i]?.sheet.id;
    if (sheetId && issued.has(sheetId)) links.add([{ sheetId, box: { x: 20, y: y + 2 - LIST_ROW_MM, w: 170, h: LIST_ROW_MM + row.below } }], { w: 210, h: 297 });
    y += row.below;
  }
}

/** One SVG run drawn onto the current page, attached off-screen while svg2pdf measures it. */
async function drawRun(doc: jsPDF, svg: SVGSVGElement, w: number, h: number): Promise<void> {
  const host = document.createElement('div');
  host.style.cssText = 'position:absolute;left:-10000px;top:0;width:0;height:0;overflow:hidden';
  host.appendChild(document.adoptNode(svg));
  document.body.appendChild(host);
  try {
    await doc.svg(svg, { x: 0, y: 0, width: w, height: h });
  } finally {
    host.remove();
  }
}

/**
 * Draw a sheet's SVG on the current page, run by run, each in its layer. `lines` is the sheet's line work, written
 * straight into the page; with `null` every run goes through svg2pdf, which draws the same page a call a point.
 * `turn` is the turn the page gets between runs; one that throws (a Cancel) ends the sheet between two layers.
 */
export async function drawSheet(doc: jsPDF, oc: OptionalContent, root: SVGSVGElement, w: number, h: number, labels: Pick<PdfLabels, 'groups' | 'roles' | 'drafting'>, lines: LineWork | null = lineWork(root), turn: Turn = pageTurn): Promise<void> {
  const split = phase('pdf-runs');
  const runs = lines ? layerRuns(root, lines.holds) : layerRuns(root);
  split();
  // svg2pdf's awaits resolve as microtasks, so a sheet's runs ran back to back as one task: the page gets a turn between them.
  const breathe = breather(50, turn);
  for (const run of runs) {
    await breathe();
    await oc.inLayer(layerName(run.layer, labels), async () => {
      const drawn = phase('lines' in run ? 'pdf-direct' : 'pdf-svg2pdf');
      try {
        if ('lines' in run) lines?.draw(doc, run.lines, w, h);
        else await drawRun(doc, run.svg, w, h);
      } finally {
        drawn();
      }
    });
  }
}

/** Draw one sheet; returns its text and whether serif or monospace text had to be set in the embedded font. */
async function sheetPage(doc: jsPDF, oc: OptionalContent, svgText: string, w: number, h: number, labels: PdfLabels, embedded: boolean, turn: Turn, issued: readonly ProjectSheet[]): Promise<{ text: string; replaced: boolean; links: SheetLink[] }> {
  const read = phase('pdf-parse');
  const parsed = new DOMParser().parseFromString(svgText, 'image/svg+xml');
  if (parsed.querySelector('parsererror')) throw new Error('The sheet drawing did not parse as SVG.');
  const root = parsed.documentElement as unknown as SVGSVGElement;
  const replaced = useEmbeddedFont(root, embedded);
  alignByTextLength(root);
  const text = root.textContent ?? '';
  const links = referenceLinks(root, issued);
  read();
  await drawSheet(doc, oc, root, w, h, labels, undefined, turn);
  return { text, replaced, links };
}

/**
 * The issued set as PDF bytes. `svgs` maps a sheet id to its SVG text sized in millimetres. Stopped by
 * `options.signal`, it rejects with an `AbortError` within a turn and returns nothing.
 */
export async function buildIssuePdf(plan: IssuePlan, svgs: ReadonlyMap<string, string>, projectName: string, labels: PdfLabels, options: PdfOptions = {}): Promise<Uint8Array> {
  const { signal } = options;
  // Every turn the PDF step takes reads the Cancel: the one before each sheet, a sheet's breather, a compression's slices.
  const turn = stoppable(options.turn ?? pageTurn, signal);
  stopIfAborted(signal);
  mark(PDF_MARKS.start);
  const { jsPDF } = await import('jspdf');
  await import('svg2pdf.js');
  stopIfAborted(signal);
  const sheets = plan.sheets.filter(({ sheet }) => svgs.has(sheet.id));
  const first = plan.listFirst || options.opis || sheets.length === 0 ? { w: 210, h: 297 } : paperOf(sheets[0].sheet);
  const created = options.created ?? new Date();
  const doc = new jsPDF({ unit: 'mm', format: pdfPageFormat(first.w, first.h), orientation: first.w > first.h ? 'landscape' : 'portrait', compress: true });
  const embedded = await embedFonts(doc, options.loadFont);
  // The fonts are fetched: a Cancel can have arrived meanwhile.
  stopIfAborted(signal);
  const warn = options.onWarning ?? (() => {});
  if (!embedded) warn({ key: 'issue.msg.fontMissing', params: {} });
  const written: string[] = [];
  let replaced = false;
  // The outline's titles are PDF text strings: UTF-16 when they are not plain ASCII (jsPDF writes them as Latin-1).
  (doc.outline as unknown as { makeString(v: string): string }).makeString = pdfText;
  // The document information is written by jsPDF as Latin-1 too: accents are folded there (the archival XMP keeps the exact text).
  const fold = (v: string) => v.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\x20-\x7e]/g, '?');
  doc.setProperties({ title: fold(`${projectName} ${plan.name}`.trim()), subject: fold(`${labels.issue}: ${plan.name} (${plan.date})`), creator: 'IfcSheet' });
  if (options.archival) archival(doc, jsPDF.version, `${projectName} ${plan.name}`.trim(), created);
  else doc.setCreationDate(created);
  if (options.fileId !== undefined) doc.setFileId(pdfFileId(options.fileId));
  doc.setDisplayMode('fullwidth', 'continuous', 'UseOutlines');
  const oc = optionalContent(doc);
  const links = pageLinks(doc), issued = sheets.map(({ sheet }) => sheet);
  // The signal too: once a page is handed to the worker the page only waits for it, and takes no turn a Cancel is read in.
  const streams = pageStreams(doc, jsPDF.API as unknown as StreamFilters, turn, signal);
  const takeFontBack = await lendEmbeddedFont(doc);
  // A set stopped on the way (a Cancel, a sheet that does not parse) ends the worker that compresses its pages.
  let bytes: Uint8Array;
  try {
    // The pages drawn so far are finished once the next thing starts a page of its own: they are compressed then, not all at the end.
    let finished = 0;
    const finishPages = async () => {
      // A turn first: the page's last layer run and the start of its compression are not one task.
      if (finished < doc.getNumberOfPages()) await turn();
      const done = phase('pdf-compress');
      while (finished < doc.getNumberOfPages()) await streams.finish(++finished);
      done();
    };
    let firstPage = true;
    const nextPage = (w: number, h: number) => {
      if (!firstPage) doc.addPage(pdfPageFormat(w, h), w > h ? 'landscape' : 'portrait');
      firstPage = false;
    };
    if (plan.listFirst) {
      nextPage(210, 297);
      listPage(doc, plan, projectName, labels, embedded ? FONT_FAMILY : FALLBACK_FAMILY, links, new Set(issued.map((s) => s.id)));
      written.push(projectName, plan.name, plan.status ?? '', ...plan.sheets.map(({ row }) => `${row.number} ${row.title} ${row.revision}`));
      doc.outline.add(null, labels.title, { pageNumber: doc.getNumberOfPages() });
      await finishPages();
    }
    if (options.opis) {
      nextPage(PAC_OPIS_PAPER.w, PAC_OPIS_PAPER.h);
      opisPage(doc, options.opis, embedded ? FONT_FAMILY : FALLBACK_FAMILY);
      written.push(options.opis.title, options.opis.law, options.opis.project, ...options.opis.rows.map((r) => `${r.point} ${r.name}`));
      doc.outline.add(null, options.opis.title, { pageNumber: doc.getNumberOfPages() });
      await finishPages();
    }
    for (const { sheet, row } of sheets) {
      // A turn of the event loop before each sheet: the page answers between them (svg2pdf's awaits resolve as microtasks, so
      // a set's pages ran back to back, 4 s on a large model's last ones, 2026-12-18). A Cancel stops the set here.
      await turn();
      const whole = phase('pdf-sheet', row.number);
      const { w, h } = paperOf(sheet);
      nextPage(w, h);
      const finishPage = trueSizePage(doc, w, h);
      doc.outline.add(null, `${row.number} ${row.title}`, { pageNumber: doc.getNumberOfPages() });
      const page = await sheetPage(doc, oc, svgs.get(sheet.id) ?? '', w, h, labels, embedded, turn, issued);
      written.push(page.text);
      replaced ||= page.replaced;
      finishPage();
      links.opens(sheet.id);
      links.add(page.links, { w, h });
      await finishPages();
      whole();
    }
    if (replaced) warn({ key: 'issue.msg.fontReplaced', params: {} });
    const missing = embedded ? missingGlyphs(doc, written.join('\n')) : [];
    if (missing.length > 0) warn({ key: 'issue.msg.missingGlyphs', params: { chars: missing.slice(0, QUOTED_GLYPHS).join(' ') + (missing.length > QUOTED_GLYPHS ? ' …' : '') } });
    stopIfAborted(signal);
    const wrote = phase('pdf-output');
    bytes = await streams.output();
    wrote();
  } finally {
    streams.dispose();
    takeFontBack();
  }
  // Writing the file took turns of its own: a Cancel during them leaves no bytes to save.
  stopIfAborted(signal);
  mark(PDF_MARKS.end);
  return bytes;
}
