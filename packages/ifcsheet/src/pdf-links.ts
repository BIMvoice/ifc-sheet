/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The links of a PDF of sheets: a click on a mark's sheet reference ("1 / A-301") opens that sheet's page, fitted to the window. They have
 * no border and draw nothing, so the paper is the same. A reference whose sheet is not in the file gets none. The app's issued PDF and
 * `exportPdf` both write them here. Imports no PDF library: the caller hands its document over.
 */

import type { jsPDF } from 'jspdf';
import { pdfPageFormat } from './pdf-paths.js';

/** Millimetres from the page's top left. */
export interface LinkBox { x: number; y: number; w: number; h: number }
export interface SheetLink { sheetId: string; box: LinkBox }

/** Round a reference's text, in its own height: a small text is easier to hit. */
export const LINK_PAD = 0.3;
/** A capital's height in the text's own. */
const CAP = 0.75;

/** The sheet among `issued` that the reference `label` to view `viewId` names. A view on two sheets is named on the first: the text decides, or a set cut down to a book would link to the other. */
export function sheetNamed<S extends { number: string; viewports?: readonly { viewId: string }[] }>(label: string, viewId: string, issued: readonly S[]): S | undefined {
  const text = label.trim();
  return issued.find((s) => (text.endsWith(`/ ${s.number}`) || text.endsWith(`/${s.number}`)) && (s.viewports ?? []).some((v) => v.viewId === viewId));
}

/** The box round a text of `width` mm standing at `at`, turned `angle` degrees counter-clockwise about it. */
export function textLinkBox(t: { at: { x: number; y: number }; size: number; align?: 'left' | 'center' | 'right'; angle?: number }, width: number): LinkBox {
  const pad = LINK_PAD * t.size, start = t.align === 'center' ? -width / 2 : t.align === 'right' ? -width : 0;
  const cos = Math.cos(((t.angle ?? 0) * Math.PI) / 180), sin = Math.sin(((t.angle ?? 0) * Math.PI) / 180);
  // Along the text and up from its line; the page's y runs down.
  const corners = [start - pad, start + width + pad].flatMap((u) => [-pad, CAP * t.size + pad].map((v) => ({ x: t.at.x + u * cos - v * sin, y: t.at.y - u * sin - v * cos })));
  const xs = corners.map((c) => c.x), ys = corners.map((c) => c.y);
  return { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) };
}

export interface PageLinks {
  /** Put `links` on the current page; `paper` is its size in mm. */
  add(links: readonly SheetLink[], paper: { w: number; h: number }): void;
  /** Say that `sheetId` is on the current page. A link may be added before the page it opens exists. */
  opens(sheetId: string): void;
}

export function pageLinks(doc: jsPDF): PageLinks {
  // jsPDF reads a link's page as it writes the file, so the page is filled in when the sheet gets there.
  const options = new Map<string, { pageNumber: number; magFactor: string }>();
  const of = (sheetId: string) => {
    let o = options.get(sheetId);
    if (!o) options.set(sheetId, (o = { pageNumber: 0, magFactor: 'Fit' }));
    return o;
  };
  return {
    add(links, { w, h }) {
      // A paper over 5080 mm is written in units of its own (`trueSizePage`), and a link's box is in the page's units.
      const k = pdfPageFormat(w, h)[0] / w;
      for (const { sheetId, box } of links) doc.link(box.x * k, box.y * k, box.w * k, box.h * k, of(sheetId));
    },
    opens(sheetId) {
      of(sheetId).pageNumber = doc.getNumberOfPages();
    },
  };
}
