/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The issued PDF's page streams are deflated by a worker where one can run and by the page where none can
 * (`pdf-streams.ts`, `pdf-deflate.ts`). Either way a page's stream is the same bytes, the ones the deflater gives
 * when fed 64 KiB at a time, and neither does more than its budget of work between two turns of the event loop:
 * counted here in bytes handed over, not read off a clock.
 */
import '@/test/setup-dom.js';
import { afterEach, describe, it, mock } from 'node:test';
import assert from 'node:assert/strict';
import { unzlibSync, Zlib } from 'fflate';
import * as jspdf from 'jspdf';
import { CHUNK, deflateAnswers, zlibFeed, type DeflateRequest, type DeflateWorker } from './pdf-deflate.js';
import { deflateStrings, deflateStringsOffThread, pageStreams, setDeflateWorkerFactoryForTests, SLICE_BYTES, WORKER_BATCH_BYTES, type StreamFilters } from './pdf-streams.js';
import { stoppable } from './turns.js';

const FILTERS = jspdf.jsPDF.API as unknown as StreamFilters;
const latin1 = (s: string) => Uint8Array.from(Buffer.from(s, 'latin1'));

/** Page content as a sheet's pens write it: long strings of points that do not repeat. */
function pen(points: number, seed: number): string {
  let d = '';
  let n = seed;
  for (let i = 0; i < points; i++) {
    n = (n * 48271) % 2147483647;
    d += `${(n % 84100) / 100} ${((n >> 8) % 59400) / 100} m ${((n >> 4) % 84100) / 100} ${((n >> 12) % 59400) / 100} l\n`;
  }
  return `${d}S`;
}

/** A page of several megabytes, as jsPDF holds one: strings of very different lengths, an empty one and accents among them. */
const bigPage = (): string[] => ['q', pen(60000, 3), '', 'caf\u00e9 \u00ff', pen(30000, 5), '1 0 0 1 0 0 cm', pen(45000, 9), 'Q'];

/** The stream written out the plain way, without the code under test: the bytes pushed 64 KiB at a time, the rest as the last push. */
function reference(strings: readonly string[]): Uint8Array {
  const bytes = latin1(strings.join('\n'));
  const parts: Uint8Array[] = [];
  const deflater = new Zlib((data) => { parts.push(data); });
  let at = 0;
  for (; at + 65536 <= bytes.length; at += 65536) deflater.push(bytes.subarray(at, at + 65536));
  deflater.push(bytes.subarray(at), true);
  return Uint8Array.from(Buffer.concat(parts));
}

interface Log { posts: number[]; events: ('post' | 'turn')[]; ended: number; made: number }
const newLog = (): Log => ({ posts: [], events: [], ended: 0, made: 0 });

/** A worker that answers on a later task and is given the buffer, as a real one is. `fail.at`: the request (from 1) it fails on. */
function fakeWorker(log: Log, fail?: { at: number; how: 'error' | 'reply' }): DeflateWorker {
  const answer = deflateAnswers();
  let over = false;
  log.made++;
  const w: DeflateWorker = {
    onmessage: null,
    onerror: null,
    terminate: () => { over = true; log.ended++; },
    postMessage(message: DeflateRequest, transfer?: Transferable[]) {
      log.posts.push(message.bytes.length);
      log.events.push('post');
      const nth = log.posts.length;
      const request = structuredClone(message, { transfer });
      setTimeout(() => {
        if (over) return;
        if (fail?.at === nth) return void (fail.how === 'error' ? w.onerror?.({ message: 'boom' }) : w.onmessage?.({ data: { error: 'bad' } }));
        w.onmessage?.({ data: answer(request) });
      }, 0);
    },
  };
  return w;
}

let restore: (() => void) | null = null;
afterEach(() => { restore?.(); restore = null; mock.restoreAll(); });

describe('a page stream deflated by the worker and by the page', () => {
  it('is the same bytes either way: the ones of the deflater fed 64 KiB at a time', async () => {
    const strings = bigPage();
    const expected = reference(strings);
    assert.ok(latin1(strings.join('\n')).length > 3 * 1024 * 1024, 'the page is several megabytes');
    assert.deepEqual(Buffer.from(unzlibSync(expected)), Buffer.from(latin1(strings.join('\n'))), 'the reference inflates to the page');

    const onPage = latin1(await deflateStrings(strings, async () => {}));
    const log = newLog();
    const offThread = latin1(await deflateStringsOffThread(strings, fakeWorker(log), async () => {}));

    assert.ok(log.posts.length > 10, `the worker was handed the page in batches: ${log.posts.length}`);
    assert.ok(Buffer.from(onPage).equals(Buffer.from(expected)), 'the page\'s own stream is the reference');
    assert.ok(Buffer.from(offThread).equals(Buffer.from(expected)), 'the worker\'s stream is the reference');
  });

  it('is the same bytes for a page that ends on a chunk, an empty page and a short one', async () => {
    const exact = ['x'.repeat(CHUNK - 1), 'y'.repeat(3 * CHUNK)]; // with its line feed: four chunks and nothing left
    assert.equal(exact.join('\n').length % WORKER_BATCH_BYTES, 0);
    for (const strings of [exact, [], [''], ['0 0 m 1 1 l S']]) {
      const expected = Buffer.from(reference(strings));
      assert.ok(Buffer.from(latin1(await deflateStrings(strings, async () => {}))).equals(expected), `on the page: ${strings.length} strings`);
      assert.ok(Buffer.from(latin1(await deflateStringsOffThread(strings, fakeWorker(newLog()), async () => {}))).equals(expected), `by the worker: ${strings.length} strings`);
    }
  });

  it('deflates one stream after another on the same worker', async () => {
    const worker = fakeWorker(newLog());
    for (const strings of [bigPage().slice(0, 3), ['0 0 m 1 1 l S'], bigPage().slice(4)]) {
      assert.ok(Buffer.from(latin1(await deflateStringsOffThread(strings, worker, async () => {}))).equals(Buffer.from(reference(strings))));
    }
  });
});

describe('the work done between two turns of the event loop', () => {
  it('on the page: never more than a slice of bytes deflated, a chunk a push', async () => {
    const strings = bigPage();
    const total = latin1(strings.join('\n')).length;
    const feed = zlibFeed();
    let sinceTurn = 0;
    let most = 0;
    let largestPush = 0;
    let turns = 0;
    await deflateStrings(strings, async () => { turns++; sinceTurn = 0; }, undefined, (bytes, final) => {
      sinceTurn += bytes.length;
      most = Math.max(most, sinceTurn);
      largestPush = Math.max(largestPush, bytes.length);
      return feed(bytes, final);
    });
    assert.equal(largestPush, CHUNK, 'the deflater is fed a chunk at a time');
    assert.ok(most > 0 && most <= SLICE_BYTES, `at most a slice between turns: ${most}`);
    assert.equal(turns, Math.floor(total / SLICE_BYTES), 'a turn a slice');
    assert.ok(SLICE_BYTES <= 2 * CHUNK, 'a slice is two chunks at most');
  });

  it('with the worker: the page hands over a batch and takes a turn, every time', async () => {
    const strings = bigPage();
    const total = latin1(strings.join('\n')).length;
    const log = newLog();
    await deflateStringsOffThread(strings, fakeWorker(log), async () => { log.events.push('turn'); });
    assert.ok(log.posts.every((n) => n <= WORKER_BATCH_BYTES), `no batch over ${WORKER_BATCH_BYTES}: ${Math.max(...log.posts)}`);
    assert.equal(log.posts.reduce((a, b) => a + b, 0), total, 'every byte was handed over once');
    assert.equal(log.posts.length, Math.floor(total / WORKER_BATCH_BYTES) + 1);
    for (let i = 1; i < log.events.length; i++) assert.notEqual(`${log.events[i - 1]} ${log.events[i]}`, 'post post', `a turn between batches ${i - 1} and ${i}`);
  });
});

/** Three pages with a fixed date and file id, so two documents drawn the same way are the same bytes. */
function threePages(): jspdf.jsPDF {
  const doc = new jspdf.jsPDF({ unit: 'mm', format: 'a3', orientation: 'landscape', compress: true });
  doc.setCreationDate(new Date(Date.UTC(2026, 11, 21)));
  doc.setFileId('0123456789ABCDEF0123456789ABCDEF');
  const internal = doc.internal as unknown as { write(...parts: string[]): void };
  doc.text('Parter: plan, scara 1:100 (\u00e9)', 20, 20);
  doc.addPage('a3', 'landscape');
  internal.write(pen(40000, 7));
  doc.addPage('a4', 'portrait');
  doc.text('Sectiune A-A', 20, 20);
  internal.write(pen(500, 11));
  return doc;
}

async function fileOf(doc: jspdf.jsPDF, turn: () => Promise<void> = async () => {}): Promise<Uint8Array> {
  const early = pageStreams(doc, FILTERS, turn);
  for (let n = 1; n <= doc.getNumberOfPages(); n++) await early.finish(n);
  return early.output();
}

describe('the PDF written with its pages deflated by a worker', () => {
  it('is the file the page writes alone, byte for byte, and the worker is ended once it is written', async () => {
    restore = setDeflateWorkerFactoryForTests(null);
    const alone = await fileOf(threePages());
    const log = newLog();
    setDeflateWorkerFactoryForTests(() => fakeWorker(log));
    const withWorker = await fileOf(threePages());
    assert.ok(log.posts.length >= 3, `each page went to the worker: ${log.posts.length}`);
    assert.equal(log.made, 1, 'one worker for the set');
    assert.equal(log.ended, 1, 'ended once the file is written');
    assert.ok(alone.length > 100_000, `the file holds the long page: ${alone.length}`);
    assert.ok(Buffer.from(withWorker).equals(Buffer.from(alone)), 'the same file');
  });

  for (const how of ['error', 'reply'] as const) {
    it(`falls back to the page when the worker fails (${how}), and writes the same file`, async () => {
      restore = setDeflateWorkerFactoryForTests(null);
      const alone = await fileOf(threePages());
      const warned = mock.method(console, 'warn', () => {});
      const log = newLog();
      // Page 1 is one request: the third is in the middle of the long page.
      setDeflateWorkerFactoryForTests(() => fakeWorker(log, { at: 3, how }));
      const withWorker = await fileOf(threePages());
      assert.equal(log.made, 1, 'no second worker after one failed');
      assert.equal(log.ended, 1, 'the failed worker is ended');
      assert.equal(warned.mock.callCount(), 1, 'the failure is said once');
      assert.ok(Buffer.from(withWorker).equals(Buffer.from(alone)), 'the same file');
    });
  }

  it('stopped by a Cancel: the worker is ended and the page keeps its strings', async () => {
    const log = newLog();
    restore = setDeflateWorkerFactoryForTests(() => fakeWorker(log));
    const doc = threePages();
    const pages = (doc.internal as unknown as { pages: string[][] }).pages;
    const long = pages[2].join('\n');
    assert.ok(long.length > WORKER_BATCH_BYTES, 'page 2 is longer than a batch');
    const control = new AbortController();
    let turns = 0;
    const early = pageStreams(doc, FILTERS, stoppable(async () => { turns++; control.abort(); }, control.signal));
    await early.finish(1);
    await assert.rejects(early.finish(2), (err: unknown) => err instanceof Error && err.name === 'AbortError');
    assert.equal(turns, 1, 'the first batch of page 2 was the last');
    assert.equal(log.ended, 1, 'the worker, in the middle of a stream, is ended');
    assert.equal(pages[2].join('\n'), long, 'page 2 holds its strings');
  });
});
