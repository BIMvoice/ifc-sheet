/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The issued PDF's pages compressed as each is finished (`pdf-streams.ts`) hold what jsPDF's own compression at
 * `output()` holds: the same streams once inflated, in the same order, in a file pdf.js reads the same. And the
 * compression gives the page a turn every slice, counted here by the turns it asks for, not by a clock.
 */
import '@/test/setup-dom.js';
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { unzlibSync } from 'fflate';
import * as jspdf from 'jspdf';
import { openPdf } from '@/test/pdf-read.js';
import { deflateStrings, pageStreams, SLICE_BYTES, type StreamFilters } from './pdf-streams.js';

const FILTERS = jspdf.jsPDF.API as unknown as StreamFilters;
const latin1 = (s: string) => Uint8Array.from(Buffer.from(s, 'latin1'));

/** Page content as a sheet's pens write it: a few long strings of points that do not repeat. */
function pen(points: number, seed: number): string {
  let d = '';
  let n = seed;
  for (let i = 0; i < points; i++) {
    n = (n * 48271) % 2147483647;
    d += `${(n % 84100) / 100} ${((n >> 8) % 59400) / 100} m ${((n >> 4) % 84100) / 100} ${((n >> 12) % 59400) / 100} l\n`;
  }
  return `${d}S`;
}

/** Every stream of a PDF jsPDF wrote, in file order: its bytes as stored and whether it is deflated. */
function streams(pdf: Uint8Array): { data: Uint8Array; flate: boolean }[] {
  const text = Buffer.from(pdf).toString('latin1');
  const head = /<<\n((?:\/[^\n]*\n)+)>>\nstream\n/g;
  const out: { data: Uint8Array; flate: boolean }[] = [];
  for (let m = head.exec(text); m; m = head.exec(text)) {
    const length = Number(/\/Length (\d+)/.exec(m[1])?.[1]);
    assert.ok(Number.isInteger(length), `a stream says its length: ${m[1]}`);
    assert.equal(text.slice(head.lastIndex + length, head.lastIndex + length + 10), '\nendstream', 'the length is the stream\'s');
    out.push({ data: latin1(text.slice(head.lastIndex, head.lastIndex + length)), flate: m[1].includes('/Filter /FlateDecode') });
    head.lastIndex += length;
  }
  return out;
}

/** Three pages: text with an accent, a long pen, and both; the same calls for either way of writing the file. */
function threePages(): jspdf.jsPDF {
  const doc = new jspdf.jsPDF({ unit: 'mm', format: 'a3', orientation: 'landscape', compress: true });
  doc.setCreationDate(new Date(Date.UTC(2026, 11, 21)));
  const internal = doc.internal as unknown as { write(...parts: string[]): void };
  doc.text('Parter: plan, scara 1:100 (é)', 20, 20);
  doc.addPage('a3', 'landscape');
  internal.write(pen(40000, 7));
  doc.addPage('a4', 'portrait');
  doc.text('Sectiune A-A', 20, 20);
  internal.write(pen(500, 11));
  doc.line(10, 10, 200, 10);
  return doc;
}

describe('the issued PDF\'s pages compressed as each is finished', () => {
  it('inflate to the streams jsPDF\'s own compression holds, in a file that reads the same', async () => {
    const own = streams(new Uint8Array(threePages().output('arraybuffer')));
    const doc = threePages();
    let turns = 0;
    const early = pageStreams(doc, FILTERS, async () => { turns++; });
    for (let n = 1; n <= doc.getNumberOfPages(); n++) await early.finish(n);
    const bytes = await early.output();
    const now = streams(bytes);

    assert.ok(own.length >= 3, `the file has a stream per page: ${own.length}`);
    assert.equal(now.length, own.length);
    for (const [i, was] of own.entries()) {
      assert.equal(now[i].flate, was.flate, `stream ${i} is filtered the same`);
      const [a, b] = was.flate ? [unzlibSync(was.data), unzlibSync(now[i].data)] : [was.data, now[i].data];
      assert.deepEqual(Buffer.from(b), Buffer.from(a), `stream ${i} holds the same bytes`);
    }
    // The measure is not empty: the long page is among them, and it was compressed in slices.
    assert.ok(own.some((s) => s.flate && unzlibSync(s.data).length > SLICE_BYTES), 'a page is longer than a slice');
    assert.ok(turns >= 1, `the long page gave the page a turn: ${turns}`);

    const { pdf, close } = await openPdf(bytes);
    try {
      assert.equal(pdf.numPages, 3);
      const text = await (await pdf.getPage(3)).getTextContent();
      assert.ok(text.items.some((item) => 'str' in item && item.str === 'Sectiune A-A'));
    } finally {
      await close();
    }
    // jsPDF's own filters are back once the file is written.
    assert.equal(streams(new Uint8Array(threePages().output('arraybuffer'))).length, own.length);
  });

  it('gives the page a turn after every slice, and the stream inflates to the strings joined by line feeds', async () => {
    const strings = ['q', pen(24000, 3), '', 'caf\u00e9 \u00ff', pen(8000, 5), 'Q'];
    const joined = latin1(strings.join('\n'));
    for (const slice of [65536, 131072]) {
      let turns = 0;
      const stream = await deflateStrings(strings, async () => { turns++; }, slice);
      assert.deepEqual(Buffer.from(unzlibSync(latin1(stream))), Buffer.from(joined));
      assert.ok(joined.length > 4 * slice, `the strings are several slices long: ${joined.length}`);
      assert.equal(turns, Math.floor(joined.length / slice), `a turn a slice of ${slice}`);
    }
  });

  it('writes an empty page and a short one as whole streams', async () => {
    for (const strings of [[], [''], ['0 0 m 1 1 l S']]) {
      const stream = await deflateStrings(strings, async () => {});
      assert.equal(Buffer.from(unzlibSync(latin1(stream))).toString('latin1'), strings.join('\n'));
    }
  });

  it('refuses to write the file when a page was drawn on after it was finished', async () => {
    const doc = threePages();
    const early = pageStreams(doc, FILTERS, async () => {});
    await early.finish(3);
    doc.line(10, 20, 200, 20);
    await assert.rejects(early.output(), /after it was finished/);
    // And the class is left as it was: another document still writes.
    assert.ok(threePages().output('arraybuffer').byteLength > 1000);
  });
});
