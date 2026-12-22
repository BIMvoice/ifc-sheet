/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The issued PDF's page streams, compressed as each page is finished and not all at once when the file is written.
 *
 * jsPDF keeps every page as its list of strings until `output()`, and there joins, deflates and re-reads each of them
 * in one go: on a large set that held the page for seconds at the very end of the issue, with every sheet's whole
 * content still in memory. Here a finished page is deflated at once, a slice at a time with a turn of the event loop
 * between slices, and its strings are let go; jsPDF keeps a one-line stand-in for it, and when it writes the file it
 * is handed the bytes already made.
 *
 * The file is the same to a reader: each stream inflates to exactly the bytes jsPDF would have deflated (the page's
 * strings joined by a line feed, a byte a character), at the same level, as one zlib stream under `/FlateDecode`.
 * The deflated bytes themselves can differ by a few, since a stream fed in pieces ends its blocks elsewhere.
 */

import { Zlib } from 'fflate';
import type { jsPDF } from 'jspdf';
import { pageTurn, type Turn } from './turns';

/** The bytes handed to the deflater at a time (the size its buffer is made for). */
const CHUNK = 65536;
/** The bytes deflated between two turns of the event loop: some tens of milliseconds of work. */
export const SLICE_BYTES = 8 * CHUNK;
/** The characters of the written file turned to bytes between two turns. */
const OUTPUT_SLICE = 4 * 1024 * 1024;
/** What a finished page holds in jsPDF in place of its content: a PDF comment no drawing writes. */
const STAND_IN = '%ifcsheet-page-stream ';

/** Bytes as jsPDF holds them: a string of one character a byte. */
function binary(bytes: Uint8Array): string {
  const parts: string[] = [];
  for (let i = 0; i < bytes.length; i += 8192) parts.push(String.fromCharCode(...bytes.subarray(i, i + 8192)));
  return parts.join('');
}

/**
 * `strings` joined by line feeds, deflated as one zlib stream (a byte a character, as jsPDF reads a page), with a
 * turn of the event loop after every `sliceBytes` of them. Returns the stream as a string of one character a byte.
 */
export async function deflateStrings(strings: readonly string[], turn: Turn = pageTurn, sliceBytes = SLICE_BYTES): Promise<string> {
  const out: string[] = [];
  // No options: the level jsPDF's own `zlibSync` call takes.
  const deflater = new Zlib((data) => { out.push(binary(data)); });
  const buffer = new Uint8Array(CHUNK);
  let fill = 0;
  let sinceTurn = 0;
  const flush = async () => {
    deflater.push(buffer.subarray(0, fill));
    sinceTurn += fill;
    fill = 0;
    if (sinceTurn >= sliceBytes) {
      sinceTurn = 0;
      await turn();
    }
  };
  for (let n = 0; n < strings.length; n++) {
    if (n > 0) {
      buffer[fill++] = 10;
      if (fill === CHUNK) await flush();
    }
    const s = strings[n];
    for (let i = 0; i < s.length;) {
      const end = Math.min(s.length, i + CHUNK - fill);
      while (i < end) buffer[fill++] = s.charCodeAt(i++);
      if (fill === CHUNK) await flush();
    }
  }
  deflater.push(buffer.subarray(0, fill), true);
  return out.join('');
}

interface Filtered { data: string; reverseChain: string }
/** jsPDF's stream filters (`jsPDF.API`): every stream of the file goes through this as it is written. */
export interface StreamFilters { processDataByFilters(data: string, chain: string | string[]): Filtered }

export interface PageStreams {
  /** Deflate page `n` (from 1) now, in slices; nothing may be drawn on it afterwards. A page already finished is left. */
  finish(n: number): Promise<void>;
  /** The file's bytes: what `doc.output('arraybuffer')` gives, with the finished pages' streams as they were made. */
  output(): Promise<Uint8Array>;
}

const flateOnly = (chain: string | string[]) => Array.isArray(chain) && chain.length === 1 && chain[0] === 'FlateEncode';

/** The page streams of `doc`, a document made with `compress: true`; `filters` is its class's `jsPDF.API`. */
export function pageStreams(doc: jsPDF, filters: StreamFilters, turn: Turn = pageTurn): PageStreams {
  const pages = (doc.internal as unknown as { pages: string[][] }).pages;
  /** A finished page's stand-in, with its page and its stream. */
  const made = new Map<string, { n: number; stream: string }>();
  return {
    async finish(n) {
      const page = pages[n];
      if (!page || (page.length === 1 && made.has(page[0]))) return;
      const standIn = `${STAND_IN}${n}`;
      made.set(standIn, { n, stream: await deflateStrings(page, turn) });
      // In place: jsPDF holds this very list as the page.
      page.length = 0;
      page.push(standIn);
    },
    async output() {
      const drawnOn = () => new Error('A PDF page was drawn on after it was finished, or the document is not compressed.');
      for (const [standIn, { n }] of made) if (pages[n].length !== 1 || pages[n][0] !== standIn) throw drawnOn();
      const own = filters.processDataByFilters;
      // jsPDF reports an error thrown while it writes the file to the console and goes on, so one is kept and thrown after.
      let failed = false;
      let text: unknown;
      // Only while jsPDF writes the file, which it does in one go: the class is every document's.
      filters.processDataByFilters = (data, chain) => {
        if (typeof data !== 'string' || !data.startsWith(STAND_IN)) return own.call(filters, data, chain);
        const page = made.get(data);
        if (page !== undefined && flateOnly(chain)) return { data: page.stream, reverseChain: '/FlateDecode' };
        failed = true;
        return own.call(filters, data, chain);
      };
      try {
        text = doc.output();
      } finally {
        filters.processDataByFilters = own;
      }
      if (failed || typeof text !== 'string') throw drawnOn();
      const bytes = new Uint8Array(text.length);
      for (let i = 0; i < text.length;) {
        const end = Math.min(text.length, i + OUTPUT_SLICE);
        while (i < end) {
          bytes[i] = text.charCodeAt(i);
          i++;
        }
        if (i < text.length) await turn();
      }
      return bytes;
    },
  };
}
