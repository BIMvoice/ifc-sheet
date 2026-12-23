/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Text in the issued PDF as wide as it is drawn. svg2pdf places a centred or right-aligned text, and spreads the letters of
 * one with a `textLength`, by the width the browser gives it. The page has no Inter, so the browser measured its default face:
 * on the demo project a dimension stood 0.7 mm right of its middle and a room's name ran 3.4 mm past its length. The page is
 * lent the font the PDF embeds while the sheets are drawn, and a text with a `textLength` is placed by that length, which
 * svg2pdf leaves out when it aligns.
 */

import type { jsPDF } from 'jspdf';
import { FONT_FAMILY } from './pdf-fonts';

/** jsPDF writes a glyph's plain advance, so the page measures it so: no kerning, no alternates. */
const PLAIN_ADVANCES = '"kern" 0, "calt" 0, "liga" 0';

/**
 * Lend the page the faces `doc` embeds, under the name the sheets' text carries; the function returned takes them back.
 * Nothing on screen names that family. A browser that refuses a face measures as before: the PDF is made anyway.
 */
export async function lendEmbeddedFont(doc: jsPDF): Promise<() => void> {
  const lent: FontFace[] = [];
  if (typeof FontFace !== 'undefined' && typeof document !== 'undefined' && document.fonts) {
    for (const [file, weight] of [['Inter-Regular.ttf', '400'], ['Inter-Bold.ttf', '700']]) {
      const held = doc.getFileFromVFS(file);
      if (!held) continue;
      try {
        const face = new FontFace(FONT_FAMILY, Uint8Array.from(held, (c) => c.charCodeAt(0)), { weight, featureSettings: PLAIN_ADVANCES } as FontFaceDescriptors);
        document.fonts.add(await face.load());
        lent.push(face);
      } catch (err) {
        console.warn('[ifcsheet] the page could not measure text in the PDF font', err);
      }
    }
  }
  return () => lent.forEach((face) => document.fonts.delete(face));
}

/** Start each centred or right-aligned text that has a `textLength` where a line of that length starts. */
export function alignByTextLength(root: Element): void {
  for (const text of Array.from(root.querySelectorAll('text[textLength]'))) {
    const anchor = text.getAttribute('text-anchor');
    const length = Number(text.getAttribute('textLength'));
    if ((anchor !== 'middle' && anchor !== 'end') || !(length > 0) || text.childElementCount > 0) continue;
    text.setAttribute('x', String(Number(text.getAttribute('x')) - (anchor === 'end' ? length : length / 2)));
    text.setAttribute('text-anchor', 'start');
  }
}
