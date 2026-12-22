/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * For the tests of what reads a sheet's paper while a heavy view is still with the pens worker (`pens-on-paper.ts`): a project
 * of one sheet showing one heavy view, the line pens found in whatever was written (an SVG, a print document, a picture), and
 * the seams a test catches the writing at (the download's blob, the print frame's document).
 */

import { heavyDrawing } from '@/test/pens-worker-fixture.js';
import { addProjectSheet, addProjectView, resetProject, useProjectStore } from '@/project/project-store';
import { EMPTY_VIEW_DRAWING, useViewDrawings } from '@/project/view-drawings';
import type { ProjectSheet, SheetViewport } from '@/project/types';

let viewId = '';

/** The view's drawing made anew: the merge and the pens are kept per drawing, so each mount that is to wait needs its own. */
export function redraw(): void {
  useViewDrawings.setState({ byView: { [viewId]: { ...EMPTY_VIEW_DRAWING, drawing: heavyDrawing(), status: 'ready' } } });
}

/** A project of one sheet with one heavy plan on it, its drawing ready. */
export function heavySheet(): ProjectSheet {
  resetProject();
  viewId = addProjectView({ kind: 'plan', name: 'Ground floor', level: { name: 'L0', elevation: 0 }, cutHeight: 1.2, scale: 100 } as never);
  const id = addProjectSheet('Plans');
  const viewport: SheetViewport = { id: 'vp-1', viewId, x: 200, y: 150, scale: 100, width: 0, height: 0, center: null };
  useProjectStore.setState((s) => ({ name: 'House', sheets: s.sheets.map((x) => (x.id === id ? { ...x, viewports: [viewport] } : x)) }));
  redraw();
  return useProjectStore.getState().sheets.find((s) => s.id === id)!;
}

export function clearHeavySheet(): void {
  resetProject();
  useViewDrawings.setState({ byView: {} });
}

export type LinePens = (string | null)[][];

/** The line pens of the sheet in `text` (an SVG document, or a print document holding one): layer, colour, width and path. */
export function linePens(text: string | undefined): LinePens {
  const from = text?.indexOf('<svg') ?? -1;
  const to = text?.lastIndexOf('</svg>') ?? -1;
  if (!text || from < 0 || to < 0) return [];
  const doc = new DOMParser().parseFromString(text.slice(from, to + '</svg>'.length), 'image/svg+xml');
  return [...doc.querySelectorAll('path[data-dxf-layer="CUT"], path[data-dxf-layer="SEEN"]')]
    .map((p) => [p.getAttribute('data-dxf-layer'), p.getAttribute('stroke'), p.getAttribute('stroke-width'), p.getAttribute('d')]);
}

/** Whether these are a drawn sheet's pens: cut and seen, each with a path. A test's expectation is checked with it, so it cannot pass on nothing. */
export const hasPens = (pens: LinePens): boolean => pens.length >= 2 && pens.every((p) => (p[3] ?? '').length > 0);

type UrlSeam = { createObjectURL: (b: Blob) => string; revokeObjectURL: (u: string) => void };
type FrameSeam = { contentDocument: unknown; contentWindow: unknown };

/**
 * Catches what the page writes until `restore()`: every download's blob (`URL.createObjectURL`, which `lib/export/download.ts`
 * calls) and every document sent to print (the hidden frame `printHtml` writes into; nothing is printed).
 */
export function catchWriting(): { saved: Blob[]; printed: string[]; restore: () => void } {
  const saved: Blob[] = [];
  const printed: string[] = [];
  const url = URL as unknown as UrlSeam;
  const own = { create: url.createObjectURL, revoke: url.revokeObjectURL };
  url.createObjectURL = (b) => { saved.push(b); return 'blob:test'; };
  url.revokeObjectURL = () => {};
  const frame = window.HTMLIFrameElement.prototype as unknown as FrameSeam;
  const ownDoc = Object.getOwnPropertyDescriptor(frame, 'contentDocument');
  const ownWin = Object.getOwnPropertyDescriptor(frame, 'contentWindow');
  Object.defineProperty(frame, 'contentDocument', { configurable: true, get: () => ({ open() {}, write(html: string) { printed.push(html); }, close() {} }) });
  Object.defineProperty(frame, 'contentWindow', { configurable: true, get: () => ({ addEventListener() {}, focus() {}, print() {} }) });
  const back = (name: keyof FrameSeam, was: PropertyDescriptor | undefined) => {
    if (was) Object.defineProperty(frame, name, was);
    else Reflect.deleteProperty(frame, name);
  };
  return {
    saved, printed,
    restore() {
      url.createObjectURL = own.create;
      url.revokeObjectURL = own.revoke;
      back('contentDocument', ownDoc);
      back('contentWindow', ownWin);
      for (const f of Array.from(document.querySelectorAll('iframe'))) f.remove();
    },
  };
}

const svgProto = SVGElement.prototype as unknown as { getScreenCTM?: () => DOMMatrix };

/**
 * happy-dom has no layout and does not map presentation attributes to computed style, so the DXF walker writes no line: until
 * the way back is called, every element gets the identity as its screen CTM and the stroke and fill its attributes give, as in
 * `sheet-dxf-cli.parity.fzk.test.tsx`.
 */
export function identityCtm(): () => void {
  const was = Object.getOwnPropertyDescriptor(svgProto, 'getScreenCTM');
  const realStyle = window.getComputedStyle.bind(window);
  svgProto.getScreenCTM = () => new DOMMatrix();
  window.getComputedStyle = ((el: Element, pseudo?: string | null) => new Proxy(realStyle(el, pseudo), {
    get: (target, key) => {
      if (key === 'stroke' || key === 'fill') return target[key] || el.getAttribute(key) || '';
      const value: unknown = Reflect.get(target, key);
      return typeof value === 'function' ? value.bind(target) : value;
    },
  })) as typeof window.getComputedStyle;
  return () => {
    window.getComputedStyle = realStyle;
    if (was) Object.defineProperty(svgProto, 'getScreenCTM', was);
    else delete svgProto.getScreenCTM;
  };
}

/** The button of `ui` that reads `label`. */
export function buttonNamed(ui: ParentNode, label: string): HTMLButtonElement {
  const found = [...ui.querySelectorAll('button')].find((b) => b.textContent?.trim() === label);
  if (!found) throw new Error(`no button reads "${label}"`);
  return found;
}
