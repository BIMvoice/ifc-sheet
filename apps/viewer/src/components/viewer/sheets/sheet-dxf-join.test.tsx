/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The app's sheet DXF joins a drawing pen's lines where they meet, as the engine's does (`joinRuns`): a wall's outline is one closed polyline.
 * What a person drafted stays the entities they drew.
 */

import '@/test/setup-dom.js';
import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { cleanup } from '@/test/render.js';
import { svgToDxf } from './sheet-dxf';

const NS = 'http://www.w3.org/2000/svg';
/** The four edges of a 40 by 20 mm rectangle, each its own subpath. */
const EDGES = 'M100 100L140 100M140 120L140 100M100 120L140 120M100 120L100 100';

/** A viewport with one path on `layer`. */
function sheet(layer: string): SVGSVGElement {
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 420 297');
  svg.innerHTML = `<g data-dxf-frame="100 100 20"><path d="${EDGES}" style="stroke:#000000" data-dxf-layer="${layer}"></path></g>`;
  document.body.appendChild(svg);
  return svg;
}

/** Each LINE and LWPOLYLINE on `layer`: its type, whether closed, and its number of vertices. */
function strokes(svg: SVGSVGElement, layer: string): string[] {
  const l = new TextDecoder('latin1').decode(svgToDxf(svg, 297, 'm', 1, [])).split(/\r?\n/).map((v) => v.trim());
  const out: string[] = [];
  for (let i = l.indexOf('ENTITIES') + 1; i + 1 < l.length && l[i + 1] !== 'ENDSEC'; i += 2) {
    if (l[i] !== '0') continue;
    const codes: [string, string][] = [];
    for (let j = i + 2; j + 1 < l.length && l[j] !== '0'; j += 2) codes.push([l[j], l[j + 1]]);
    const of = (code: string) => codes.filter(([c]) => c === code).map(([, v]) => v);
    if (of('8')[0] === layer) out.push(`${l[i + 1]} ${of('70')[0] === '1' ? 'closed' : 'open'} ${of('10').length + of('11').length}`);
  }
  return out;
}

describe('the app\'s sheet DXF joins a drawing\'s lines where they meet', () => {
  // happy-dom has no layout, so `getScreenCTM` is missing and the DXF walker writes nothing: give every element the identity.
  const proto = SVGElement.prototype as unknown as { getScreenCTM?: () => DOMMatrix };
  const own = Object.getOwnPropertyDescriptor(proto, 'getScreenCTM');
  beforeEach(() => { proto.getScreenCTM = () => new DOMMatrix(); });
  afterEach(() => {
    cleanup();
    document.body.innerHTML = '';
    if (own) Object.defineProperty(proto, 'getScreenCTM', own);
    else delete proto.getScreenCTM;
  });

  it('writes four loose edges of a cut as one closed polyline', () => {
    assert.deepEqual(strokes(sheet('CUT'), 'CUT'), ['LWPOLYLINE closed 4']);
  });

  it('keeps a drafted path\'s lines as they were drawn', () => {
    assert.deepEqual(strokes(sheet('A-DRAFT'), 'A-DRAFT'), ['LINE open 2', 'LINE open 2', 'LINE open 2', 'LINE open 2']);
  });
});
