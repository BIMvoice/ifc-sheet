/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The links of the issued PDF: a click on a mark's sheet reference ("1 / A-301") or on a row of the drawing list opens that
 * sheet's page, fitted to the window. They have no border and draw nothing, so the paper is the same. A reference whose sheet
 * is not in the issue gets none.
 */

import type { jsPDF } from 'jspdf';
import { pdfPageFormat } from '@bimvoice/ifcsheet/pdf-paths';
import type { ProjectSheet } from '@/project/types';
import { floats } from './pdf-direct-walk';

/** Millimetres from the page's top left. */
export interface LinkBox { x: number; y: number; w: number; h: number }
export interface SheetLink { sheetId: string; box: LinkBox }

type Target = Pick<ProjectSheet, 'id' | 'number' | 'viewports'>;

/** Round a reference's text, in its own height: a small text is easier to hit. */
const PAD = 0.3;

const numberOf = (el: Element, name: string): number => Number(el.getAttribute(name) ?? 0);

/** The box of a mark's text as `AnnotationGraphics` draws it: anchored, as wide as its `textLength`, in a group that turns it about a point. */
function textBoxOf(text: Element): LinkBox {
  const size = numberOf(text, 'font-size'), width = numberOf(text, 'textLength') || size * 0.6;
  const anchor = text.getAttribute('text-anchor');
  const x = numberOf(text, 'x') - (anchor === 'middle' ? width / 2 : anchor === 'end' ? width : 0), y = numberOf(text, 'y');
  // `rotate(degrees x y) translate(0 shift)`
  const [deg = 0, cx = 0, cy = 0, , shift = 0] = floats(text.parentElement?.getAttribute('transform') ?? '');
  const cos = Math.cos((deg * Math.PI) / 180), sin = Math.sin((deg * Math.PI) / 180);
  const corners = [x - PAD * size, x + width + PAD * size].flatMap((px) => [y - size * (0.75 + PAD), y + size * PAD].map((py) => {
    const dx = px - cx, dy = py + shift - cy;
    return { x: cx + dx * cos - dy * sin, y: cy + dx * sin + dy * cos };
  }));
  const xs = corners.map((c) => c.x), ys = corners.map((c) => c.y);
  return { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) };
}

/** Whether the middle of `box` is inside every viewport's crop round `el`: a reference cut off the paper is no link. */
function shown(el: Element, box: LinkBox, root: Element): boolean {
  const x = box.x + box.w / 2, y = box.y + box.h / 2;
  for (let g = el.closest('[clip-path]'); g; g = g.parentElement?.closest('[clip-path]') ?? null) {
    const id = /url\(#(.+)\)/.exec(g.getAttribute('clip-path') ?? '')?.[1];
    const crop = Array.from(root.getElementsByTagName('clipPath')).find((c) => c.id === id)?.querySelector('rect');
    if (!crop) continue;
    const left = numberOf(crop, 'x'), top = numberOf(crop, 'y');
    if (x < left || x > left + numberOf(crop, 'width') || y < top || y > top + numberOf(crop, 'height')) return false;
  }
  return true;
}

/** The links on a sheet's drawing: each reference whose sheet, the one its text names, is among `issued`. */
export function referenceLinks(root: Element, issued: readonly Target[]): SheetLink[] {
  return Array.from(root.querySelectorAll('[data-names-view]')).flatMap((mark) => {
    const viewId = mark.getAttribute('data-names-view');
    const label = (mark.textContent ?? '').trim();
    // A view on two sheets is named on the first: the text decides, or a set cut down to a book would link to the other.
    const target = issued.find((s) => label.endsWith(`/ ${s.number}`) || label.endsWith(`/${s.number}`) ? (s.viewports ?? []).some((v) => v.viewId === viewId) : false);
    if (!target) return [];
    return Array.from(mark.querySelectorAll('text')).map((t) => ({ sheetId: target.id, box: textBoxOf(t) })).filter(({ box }) => shown(mark, box, root));
  });
}

export interface PageLinks {
  /** Put `links` on the current page, whose drawing is done; `paper` is its size in mm. */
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
