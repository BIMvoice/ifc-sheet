/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * A set as files, from the sheet layouts (`sheet-graphic.ts`): one PDF with a
 * page per sheet, each page the sheet's paper size at true scale, and one DXF
 * per sheet (`sheet-dxf.ts`) in paper millimetres. The PDF runs in Node: jsPDF draws vector lines
 * and text in an embedded Inter (the font the app's issued PDFs embed, for
 * ș, ț and the rest of Latin Extended), needing no canvas or DOM.
 *
 * Not yet what the app exports: the app prints its sheet SVG through svg2pdf
 * (with layers, embedded fonts and archival metadata, `issue/pdf-build.ts`),
 * which only the browser renders today. The DXF is `sheet-dxf.ts`'s: the app's
 * R2000 writer and CAD layer standard, the same layers for the same things (#619).
 *
 * The underlays a sheet prints (#457) are drawn under its drawings, as the app's sheet draws them; the DXF leaves them out.
 *
 * The title block's logo is drawn when it is a PNG or JPEG (`printableLogo`).
 *
 * The drawings carry the app's pens (#34): each viewport's faces and lines as
 * `sheet-graphic.ts` grouped them through the view's styler, with the colour,
 * paper-mm width, dash and fill the app's sheet gives the same item.
 */

import type { Polyline, SheetGraphic, SheetText } from './sheet-graphic.js';
import { FILL_HATCH } from './sheet-colours.js';
import { pageLinks, sheetNamed, textLinkBox, type SheetLink } from './pdf-links.js';
import { paintRegions, pdfDateUtc, pdfFileId, pdfPageFormat, pdfText, strokeRuns, trueSizePage } from './pdf-paths.js';

/** jsPDF line widths, mm, of the sheet's own marks (the drawings take their pens from `sheet.pens`). */
const PEN = { frame: 0.5, mark: 0.18, symbol: 0.25 } as const;

/** The font file the package ships (`fonts/Inter-Regular.ttf`, SIL Open Font License), read from disk in Node. */
async function packagedFont(): Promise<Uint8Array> {
  const { readFile } = await import('node:fs/promises');
  return new Uint8Array(await readFile(new URL('../fonts/Inter-Regular.ttf', import.meta.url)));
}

/**
 * The bold file the package ships next to it (`fonts/Inter-Bold.ttf`). Missing, bold text is set in the regular
 * face and the run says so; any other read error is not a missing file and is thrown.
 */
async function packagedBold(): Promise<Uint8Array | undefined> {
  const { readFile } = await import('node:fs/promises');
  try {
    return new Uint8Array(await readFile(new URL('../fonts/Inter-Bold.ttf', import.meta.url)));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    console.warn('[ifcsheet] fonts/Inter-Bold.ttf is not in the package; bold text is set in the regular face');
    return undefined;
  }
}

/** The characters beyond WinAnsi's printable Latin-1 and its 27 extras, which jsPDF's standard fonts (Times, Courier, Helvetica) can show. */
const WIN_ANSI_EXTRA = new Set('€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ');
const winAnsi = (text: string): boolean => {
  for (const ch of text) {
    const c = ch.codePointAt(0) ?? 0;
    if (!(c < 0x7f || (c >= 0xa0 && c <= 0xff) || WIN_ANSI_EXTRA.has(ch))) return false;
  }
  return true;
};

const binary = (bytes: Uint8Array): string => {
  let out = '';
  for (let i = 0; i < bytes.length; i += 0x8000) out += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return out;
};

/**
 * Writes `bytes` over the last `marker` in the file, the same length, so no offset in the file moves. jsPDF writes the
 * document information's strings itself and takes no hex string for one, so the title goes in this way.
 */
function overwrite(file: Uint8Array, marker: string, bytes: string): void {
  let at = file.length - marker.length;
  while (at >= 0) {
    let i = 0;
    while (i < marker.length && file[at + i] === marker.charCodeAt(i)) i++;
    if (i === marker.length) break;
    at--;
  }
  if (at < 0 || bytes.length !== marker.length) throw new Error('The PDF title could not be written.');
  for (let i = 0; i < bytes.length; i++) file[at + i] = bytes.charCodeAt(i);
}

/** Draws what follows at `value` opacity, fills and lines alike (jsPDF builds its graphics state with `new`, which its typings leave out). */
function opacity(doc: import('jspdf').jsPDF, value: number): void {
  const State = doc.GState as unknown as new (parameters: Record<string, number>) => Parameters<import('jspdf').jsPDF['setGState']>[0];
  doc.setGState(new State({ opacity: value, 'stroke-opacity': value }));
}

export interface PdfOptions {
  title?: string;
  /**
   * A TrueType font to set the text in. Default: the Inter the package ships,
   * read from disk (Node). In a browser, pass the bytes (the app serves the
   * same file at `fonts/Inter-Regular.ttf`).
   */
  font?: Uint8Array;
  /** The bold of that font. Default: the Inter Bold the package ships (Node); absent, bold text is set in the regular face. */
  boldFont?: Uint8Array;
  /**
   * The creation date the file states (`/CreationDate`), written in UTC; now, in local time, when omitted. With `fileId`,
   * one of the two things that differ between two PDFs of the same sheets: give both and the bytes are the same.
   */
  created?: Date;
  /** The file's identifier (`/ID`), 32 hexadecimal digits; a random one when omitted, as a file's identifier is meant to be its own. */
  fileId?: string;
}

/** The set as one PDF, a page per sheet in the order given, each the sheet's paper size (`trueSizePage` for one over 5080 mm). Empty input makes no PDF. */
export async function exportPdf(sheets: readonly SheetGraphic[], options: PdfOptions = {}): Promise<Uint8Array> {
  if (sheets.length === 0) throw new Error('A PDF needs at least one sheet.');
  const { jsPDF } = await import('jspdf');
  const font = options.font ?? await packagedFont();
  const page = (s: SheetGraphic): { format: number[]; orientation: 'landscape' | 'portrait' } => ({ format: pdfPageFormat(s.paper.w, s.paper.h), orientation: s.paper.w > s.paper.h ? 'landscape' : 'portrait' });
  const doc = new jsPDF({ unit: 'mm', ...page(sheets[0]), compress: true });
  // A title that is not plain ASCII is written as a hex string (`pdfText`) over a stand-in of the same length, once the file is made.
  const title = options.title ?? '';
  const hexTitle = /^[\x20-\x7e]*$/.test(title) ? undefined : pdfText(title);
  const standIn = hexTitle === undefined ? title : '~'.repeat(hexTitle.length - 2);
  doc.setProperties({ title: standIn, creator: 'IfcSheet' });
  // The bookmarks' titles too: jsPDF's own literal garbles them.
  (doc.outline as unknown as { makeString(v: string): string }).makeString = pdfText;
  // jsPDF stamps the time it was made and a random identifier on every document: the two fields that differ between two PDFs of the same sheets.
  // The date is written in UTC, so the same moment is the same text on a machine in any time zone (jsPDF writes a `Date` in local time).
  if (options.created) doc.setCreationDate(pdfDateUtc(options.created) ?? options.created);
  if (options.fileId !== undefined) doc.setFileId(pdfFileId(options.fileId));
  doc.addFileToVFS('Inter-Regular.ttf', binary(font));
  doc.addFont('Inter-Regular.ttf', 'Inter', 'normal', undefined, 'Identity-H');
  const bold = options.boldFont ?? (options.font ? undefined : await packagedBold());
  if (bold) {
    doc.addFileToVFS('Inter-Bold.ttf', binary(bold));
    doc.addFont('Inter-Bold.ttf', 'Inter', 'bold', undefined, 'Identity-H');
  }
  doc.setFont('Inter', 'normal');
  const links = pageLinks(doc);
  sheets.forEach((sheet, i) => {
    if (i > 0) doc.addPage(page(sheet).format, page(sheet).orientation);
    const finishPage = trueSizePage(doc, sheet.paper.w, sheet.paper.h);
    // A pen's paths go into the page as one string, not a jsPDF call a point (`pdf-paths.ts`): the same operators, far fewer strings held.
    const stroke = (polylines: readonly Polyline[], width: number) => {
      doc.setLineWidth(width);
      strokeRuns(doc, polylines);
    };
    // The pictures laid under the views (#457), beneath everything else, each clipped to its viewport's box: the app's `<image>` and its `matrix`.
    for (const u of sheet.underlays) {
      try {
        const { fileType } = doc.getImageProperties(u.src);
        const [a, b, c, d, e, f] = u.matrix;
        // jsPDF's `cm` is in PDF points with y up; the sheet's matrix is paper mm with y down. T = F M F^-1 for F(x, y) = (x s, (H - y) s).
        const s = 72 / 25.4;
        const H = sheet.paper.h;
        doc.saveGraphicsState();
        doc.rect(u.clip.x, u.clip.y, u.clip.w, u.clip.h, null);
        doc.clip();
        doc.discardPath();
        doc.setGState(doc.GState({ opacity: u.opacity }));
        doc.setCurrentTransformationMatrix(doc.Matrix(a, -b, -c, d, s * (c * H + e), s * (H - d * H - f)));
        doc.addImage(u.src, fileType, 0, 0, u.widthPx, u.heightPx, undefined, 'FAST');
        doc.restoreGraphicsState();
      } catch (error) {
        console.warn('[ifcsheet] an underlay could not be drawn in the PDF', error);
      }
    }
    // Every run is open: a closed ring repeats its first point (`sheet-graphic.ts`), a clipped one must not be closed across the cut.
    // A colour scheme's fills go down first, under every line; each region is one even-odd path, so a hole stays open.
    for (const fill of sheet.fills) {
      doc.setFillColor(fill.colour);
      if (fill.surface) {
        // A coloured surface is filled non-zero and stroked with a hairline of its own colour, as the app's sheet draws it: viewers anti-alias the seam between two filled triangles into a faint line.
        doc.setDrawColor(fill.colour);
        doc.setLineWidth(0.1);
        paintRegions(doc, [fill.loops], 'B');
      } else paintRegions(doc, [fill.loops], 'f*');
      // A value's hatch (#493) goes over its colour and under every line.
      if (fill.hatch) {
        doc.setDrawColor(FILL_HATCH.ink);
        stroke(fill.hatch.strokes, fill.hatch.width);
      }
    }
    // The drawings by pen, in the app's paint order: the cut faces' fills, then the hidden, seen and cut lines.
    for (const pen of sheet.pens) {
      if (pen.fill) {
        doc.setFillColor(pen.fill);
        paintRegions(doc, pen.regions, 'f*');
        continue;
      }
      doc.setDrawColor(pen.stroke ?? '#000000');
      doc.setLineDashPattern(pen.dash ? [...pen.dash] : [], 0);
      stroke(pen.runs, pen.width);
    }
    doc.setLineDashPattern([], 0);
    doc.setDrawColor('#000000');
    stroke(sheet.frame, PEN.frame);
    stroke(sheet.marks, PEN.mark);
    // What the project drew with its own pens (#479): the drafts' layer pens, the dimensions' lines and ticks, the schedules' rules.
    for (const s of sheet.strokes ?? []) {
      if (s.opacity !== undefined) opacity(doc, s.opacity);
      if (s.fill) {
        doc.setFillColor(s.colour);
        const closed = s.runs.filter((run) => run.length > 2);
        // A region is one even-odd path, so an island stays open; any other fill is a path to itself.
        if (s.region) paintRegions(doc, closed.length ? [closed] : [], 'f*');
        else paintRegions(doc, closed.map((run) => [run]), 'f');
      } else {
        doc.setDrawColor(s.colour);
        doc.setLineDashPattern(s.dash ? [...s.dash] : [], 0);
        if (s.round) doc.setLineCap('round');
        stroke(s.runs, s.width);
        if (s.round) doc.setLineCap('butt');
      }
      if (s.opacity !== undefined) opacity(doc, 1);
    }
    doc.setLineDashPattern([], 0);
    doc.setDrawColor('#000000');
    // The viewports' north arrows and scale bars: the solid halves in black, every outline at the pen of the app's SITE-SYMBOLS layer.
    doc.setFillColor('#000000');
    paintRegions(doc, sheet.symbols.solids.map((pts) => [pts]), 'f');
    stroke(sheet.symbols.strokes, PEN.symbol);
    const named: SheetLink[] = [];
    for (const t of sheet.texts) {
      // jsPDF sizes text in points.
      doc.setFontSize((t.size / 25.4) * 72);
      doc.setFont(...pdfFont(t, Boolean(bold)));
      doc.setTextColor(t.colour ?? '#000000');
      if (t.angle && t.align && t.align !== 'left') {
        // jsPDF aligns along the page, not along a turned text: the start is found here, back along the text's own direction.
        const back = doc.getTextWidth(t.text) * (t.align === 'center' ? 0.5 : 1);
        const rad = (t.angle * Math.PI) / 180;
        doc.text(t.text, t.at.x - back * Math.cos(rad), t.at.y + back * Math.sin(rad), { angle: t.angle });
      } else doc.text(t.text, t.at.x, t.at.y, { align: t.align ?? 'left', ...(t.angle ? { angle: t.angle } : {}) });
      const target = t.ref?.names ? sheetNamed(t.text, t.ref.names, sheets) : undefined;
      if (target) named.push({ sheetId: target.sheetId, box: textLinkBox(t, doc.getTextWidth(t.text)) });
    }
    // The logo: fitted whole and centred in its box (the app's `xMidYMid meet`); in a strip it reads upward.
    for (const image of sheet.images) {
      try {
        const { width, height, fileType } = doc.getImageProperties(image.src);
        const turned = image.angle === 90;
        // The image's own width runs along the box's height when turned.
        const k = Math.min(image.box.w / (turned ? height : width), image.box.h / (turned ? width : height));
        const w = width * k;
        const h = height * k;
        const cx = image.box.x + image.box.w / 2;
        const cy = image.box.y + image.box.h / 2;
        // jsPDF turns the image about the point it is given; a quarter counter-clockwise puts the picture's x range at [x - h, x] and its y range at [y + h - w, y + h].
        if (turned) doc.addImage(image.src, fileType, cx + h / 2, cy + w / 2 - h, w, h, 'logo', 'FAST', 90);
        else doc.addImage(image.src, fileType, cx - w / 2, cy - h / 2, w, h, 'logo', 'FAST');
      } catch (error) {
        // A file the browser showed but jsPDF cannot decode: the sheet prints without its logo.
        console.warn('[ifcsheet] the logo could not be drawn in the PDF', error);
      }
    }
    doc.setFont('Inter', 'normal');
    doc.setTextColor('#000000');
    doc.outline.add(null, `${sheet.number} ${sheet.name}`.trim(), { pageNumber: i + 1 });
    finishPage();
    links.opens(sheet.sheetId);
    links.add(named, sheet.paper);
  });
  const file = new Uint8Array(doc.output('arraybuffer'));
  if (hexTitle !== undefined) overwrite(file, `/Title (${standIn})`, `/Title ${hexTitle}`);
  return file;
}

/**
 * The PDF font of a text: Inter (regular, or bold when `bold` and the bold file is embedded). A text with a face of its own (the "Tables"
 * style: serif, mono or italic) is set in Times, Courier or Helvetica when every letter is in WinAnsi, which those standard fonts have,
 * and in Inter when not (ș, ț, ă are not), as the app's issued PDF does (`issue/pdf-fonts.ts`).
 */
export function pdfFont(t: Pick<SheetText, 'text' | 'bold' | 'face'>, hasBold: boolean): [string, string] {
  const face = t.face;
  if (face && (face.font !== 'sans' || face.italic) && winAnsi(t.text)) {
    const family = face.font === 'serif' ? 'times' : face.font === 'mono' ? 'courier' : 'helvetica';
    return [family, t.bold ? (face.italic ? 'bolditalic' : 'bold') : face.italic ? 'italic' : 'normal'];
  }
  return ['Inter', t.bold && hasBold ? 'bold' : 'normal'];
}
