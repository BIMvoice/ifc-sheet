/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * ZIP compression off the main thread: an issue's ZIP is written by a worker where one can run and by the page where
 * none can or the worker lets the page down (`issue-zip-client.ts`, `issue-zip.ts`). Either way it is the same bytes,
 * dated to the issue and not to the moment; the files go over as copies handed over, so the page keeps its own; a
 * worker that fails or goes silent is ended and the page writes the ZIP, saying so once; and a Cancel ends the wait at
 * once, writing nothing. A model held compressed in blocks goes to the worker as its blocks, and the page never reads it
 * whole unless it writes the ZIP itself; the ZIP is the one of the model's plain bytes either way.
 */
import { afterEach, describe, it, mock } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { unzipSync } from 'fflate';
import { compressSource, compressSourceInPlace, contiguousSourceBytes, type IfcSourceBytes } from '@ifc-lite/parser';
import { inProcessZipWorker, newZipLog, type ZipWorkerOptions } from '@/test/issue-zip-worker-fixture.js';
import { zipIssueFiles, zipTime, type IssueZip, type ZipContent } from './issue-zip.js';
import { setIssueZipForTests, zipOffThread, type PageZip } from './issue-zip-client.js';

const FZK = new Uint8Array(readFileSync(new URL('../test/__fixtures__/AC20-FZK-Haus.ifc', import.meta.url)));

/** A handover's kind of files: a binary one, the committed FZK model, a name with diacritics (written as UTF-8), an empty one. */
const request = (): IssueZip => ({
  date: '2026-10-25',
  files: [
    ['Issue 1.pdf', Uint8Array.from({ length: 70_000 }, (_, i) => (i * 37 + 11) % 256)],
    ['AC20-FZK-Haus.ifc', FZK],
    ['A-101 Secțiune longitudinală.dxf', new TextEncoder().encode('0\nSECTION\n2\nENTITIES\n0\nENDSEC\n0\nEOF\n')],
    ['empty.csv', new Uint8Array(0)],
  ],
});

const same = (a: Uint8Array, b: Uint8Array) => Buffer.from(a).equals(Buffer.from(b));

/** The FZK model as the viewer holds a large one: compressed in blocks by the parser's own codec, in small blocks so there are many. */
function heldInBlocks(): IfcSourceBytes {
  const source = contiguousSourceBytes(FZK.slice());
  assert.ok(compressSourceInPlace(source, compressSource(FZK, 64 * 1024)), 'compressed in place');
  assert.equal(source.isResident, false, 'held in blocks');
  return source;
}

/** The files of `request()` with the model as `model`: its bytes, or a source that holds them. */
const withModel = (model: ZipContent): PageZip => ({
  ...request(),
  files: request().files.map(([name, bytes]): PageZip['files'][number] => [name, name === 'AC20-FZK-Haus.ifc' ? model : bytes]),
});
const pad = (n: number) => String(n).padStart(2, '0');

/** The date and time in each local file header of `zip`, as `YYYY-MM-DD hh:mm:ss` (a ZIP's MS-DOS date and time). */
function stamps(zip: Uint8Array): string[] {
  const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
  const out: string[] = [];
  for (let at = 0; at + 30 <= zip.byteLength && view.getUint32(at, true) === 0x04034b50;) {
    const time = view.getUint16(at + 10, true);
    const date = view.getUint16(at + 12, true);
    out.push(`${1980 + (date >> 9)}-${pad((date >> 5) & 15)}-${pad(date & 31)} ${pad(time >> 11)}:${pad((time >> 5) & 63)}:${pad((time & 31) * 2)}`);
    at += 30 + view.getUint16(at + 26, true) + view.getUint16(at + 28, true) + view.getUint32(at + 18, true);
  }
  return out;
}

/** The page's writer, counted: how often the ZIP was written on the page. */
function countedPage(): { calls: () => number; onPage: (r: IssueZip) => Uint8Array } {
  let calls = 0;
  return { calls: () => calls, onPage: (r) => { calls++; return zipIssueFiles(r); } };
}

let restore: (() => void) | null = null;
afterEach(() => { restore?.(); restore = null; mock.timers.reset(); mock.restoreAll(); });

describe('ZIP compression off the main thread: the bytes', () => {
  it('is the page\'s ZIP from the worker, byte for byte, with every file whole', async () => {
    const page = countedPage();
    const log = newZipLog();
    restore = setIssueZipForTests({ worker: () => inProcessZipWorker(log), onPage: page.onPage });
    const fromWorker = await zipOffThread(request());
    assert.equal(log.requests.length, 1, 'the worker wrote it');
    assert.equal(page.calls(), 0, 'the page did not');
    assert.ok(same(fromWorker, zipIssueFiles(request())), 'the same bytes as the page\'s');
    const entries = unzipSync(fromWorker);
    assert.deepEqual(Object.keys(entries), request().files.map(([name]) => name), 'the files in the order given');
    for (const [name, bytes] of request().files) assert.ok(same(entries[name], bytes), name);
  });

  it('dates every file to the issue, so the bytes do not depend on the moment they are written', () => {
    mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-10-25T08:00:00Z') });
    const first = zipIssueFiles(request());
    mock.timers.tick(Date.parse('2031-03-02T17:43:11Z') - Date.now());
    const later = zipIssueFiles(request());
    assert.ok(same(first, later), 'the same bytes five years apart');
    assert.deepEqual(stamps(first), request().files.map(() => '2026-10-25 12:00:00'));
  });

  it('dates a ZIP whose issue date it cannot hold to 1 January 1980', () => {
    for (const date of ['1979-12-31', '2100-01-01', '', 'tomorrow']) {
      assert.deepEqual(stamps(zipIssueFiles({ ...request(), date })), request().files.map(() => '1980-01-01 12:00:00'), date);
    }
    assert.equal(zipTime('2026-02-28').getDate(), 28);
  });

  it('hands the worker copies, transferred: the page keeps its own files whole', async () => {
    const log = newZipLog();
    restore = setIssueZipForTests({ worker: () => inProcessZipWorker(log) });
    const mine = request();
    await zipOffThread(mine);
    assert.deepEqual(log.transferred, [true], 'every buffer was handed over, none cloned');
    assert.equal(mine.files[1][1], FZK, 'the page still holds the model\'s own array');
    assert.equal(FZK.byteLength, readFileSync(new URL('../test/__fixtures__/AC20-FZK-Haus.ifc', import.meta.url)).byteLength, 'and it is whole');
    const handed = log.requests[0].files[1][1];
    assert.ok(handed instanceof Uint8Array && same(handed, FZK), 'the worker was given the same bytes');
  });
});

describe('ZIP compression off the main thread: a worker that lets the page down', () => {
  const failures: [string, ZipWorkerOptions | 'throws'][] = [
    ['cannot be made', 'throws'],
    ['fails with an error event', { fail: 'error' }],
    ['answers with an error', { fail: 'reply' }],
    ['never says it has the files', { silent: 'before-start' }],
    ['goes silent at work', { silent: 'after-start' }],
  ];
  for (const [how, options] of failures) {
    it(`${how}: the page writes the same ZIP and says so once`, async () => {
      const warned = mock.method(console, 'warn', () => {});
      const page = countedPage();
      const log = newZipLog();
      restore = setIssueZipForTests({
        worker: () => {
          if (options === 'throws') throw new Error('Workers are not allowed here');
          return inProcessZipWorker(log, options);
        },
        onPage: page.onPage, timeoutMs: 20, msPerMb: 0,
      });
      const zip = await zipOffThread(request());
      assert.ok(same(zip, zipIssueFiles(request())), 'the same bytes');
      assert.equal(page.calls(), 1, 'written on the page');
      assert.equal(warned.mock.callCount(), 1, 'said once');
      assert.equal(log.ended, log.made, 'a worker that was made is ended');
    });
  }

  it('is given time for the size of the files once it is at work: one slower than the start bound is still waited for', async () => {
    const warned = mock.method(console, 'warn', () => {});
    const page = countedPage();
    const log = newZipLog();
    // 20 ms to start, then 20 ms and 2 s a megabyte: the FZK model alone is over 2 MB.
    restore = setIssueZipForTests({ worker: () => inProcessZipWorker(log, { answerAfterMs: 200 }), onPage: page.onPage, timeoutMs: 20, msPerMb: 2_000 });
    const zip = await zipOffThread(request());
    assert.ok(same(zip, zipIssueFiles(request())));
    assert.deepEqual([page.calls(), warned.mock.callCount(), log.ended], [0, 0, 1], 'the worker\'s ZIP, nothing said, the worker ended');
  });

  it('where no worker can run, the page writes it and says nothing', async () => {
    const warned = mock.method(console, 'warn', () => {});
    const page = countedPage();
    restore = setIssueZipForTests({ worker: null, onPage: page.onPage });
    assert.ok(same(await zipOffThread(request()), zipIssueFiles(request())));
    assert.deepEqual([page.calls(), warned.mock.callCount()], [1, 0]);
  });
});

describe('ZIP compression off the main thread: Cancel', () => {
  const isAbort = (err: unknown) => err instanceof Error && err.name === 'AbortError';

  it('given before: nothing is handed over and nothing is written', async () => {
    const page = countedPage();
    const log = newZipLog();
    restore = setIssueZipForTests({ worker: () => inProcessZipWorker(log), onPage: page.onPage });
    const control = new AbortController();
    control.abort();
    await assert.rejects(zipOffThread(request(), control.signal), isAbort);
    assert.deepEqual([log.made, page.calls()], [0, 0]);
  });

  it('while the worker writes: the wait ends in the task the Cancel came in, the worker is ended, the page writes nothing', async () => {
    const warned = mock.method(console, 'warn', () => {});
    const page = countedPage();
    const log = newZipLog();
    const control = new AbortController();
    let settled = false;
    let settledByNextTask: boolean | null = null;
    const checked = new Promise<void>((resolve) => {
      // The Cancel comes as a click does, in a task of its own once the files are handed over; the worker never answers.
      const onPost = () => setTimeout(() => {
        control.abort();
        setTimeout(() => { settledByNextTask = settled; resolve(); }, 0);
      }, 0);
      restore = setIssueZipForTests({ worker: () => inProcessZipWorker(log, { silent: 'after-start', onPost }), onPage: page.onPage, timeoutMs: 60_000 });
    });
    const zipping = zipOffThread(request(), control.signal);
    const outcome = zipping.then(() => 'written', (err: unknown) => (isAbort(err) ? 'cancelled' : `failed: ${String(err)}`)).finally(() => { settled = true; });
    await checked;
    assert.equal(settledByNextTask, true, 'over before the next task after the Cancel');
    assert.equal(await outcome, 'cancelled');
    assert.deepEqual([log.ended, page.calls(), warned.mock.callCount()], [1, 0, 0], 'the worker ended, nothing written on the page, nothing said');
  });
});

describe('ZIP compression off the main thread: a model held compressed in blocks', () => {
  it('goes to the worker as its blocks, never read whole on the page, and the ZIP is the one of a plain source of the same bytes', async () => {
    const blocked = heldInBlocks();
    const readWhole = mock.method(blocked, 'materialize');
    const page = countedPage();
    const log = newZipLog();
    restore = setIssueZipForTests({ worker: () => inProcessZipWorker(log), onPage: page.onPage });
    const fromBlocks = await zipOffThread(withModel(blocked));
    assert.equal(readWhole.mock.callCount(), 0, 'the page never read the model whole');
    const handed = log.requests[0].files[1][1];
    assert.ok(!(handed instanceof Uint8Array) && handed.kind === 'blocked', 'the worker was given the blocks');
    assert.ok(handed.blocks.byteLength < FZK.byteLength, 'compressed, not inflated');
    assert.deepEqual(log.transferred, [true], 'copies of the blocks and their layout, handed over');
    const fromPlain = await zipOffThread(withModel(contiguousSourceBytes(FZK)));
    assert.ok(same(fromBlocks, fromPlain), 'the ZIP of a plain source of the same bytes, byte for byte');
    assert.ok(same(fromBlocks, zipIssueFiles(request())), 'and the page\'s ZIP of the bytes themselves');
    assert.equal(page.calls(), 0, 'all written by the worker');
    readWhole.mock.restore();
    assert.ok(same(blocked.materialize(), FZK), 'the model still holds its blocks, whole');
  });

  for (const [how, worker] of [['the worker fails', 'fails'], ['no worker can run', 'none']] as const) {
    it(`${how}: the page reads the model whole and writes the same ZIP`, async () => {
      mock.method(console, 'warn', () => {});
      const blocked = heldInBlocks();
      const readWhole = mock.method(blocked, 'materialize');
      const page = countedPage();
      const log = newZipLog();
      restore = setIssueZipForTests({ worker: worker === 'none' ? null : () => inProcessZipWorker(log, { fail: 'reply' }), onPage: page.onPage });
      const zip = await zipOffThread(withModel(blocked));
      assert.deepEqual([page.calls(), readWhole.mock.callCount()], [1, 1], 'written on the page, the model read whole once');
      assert.ok(same(zip, zipIssueFiles(request())), 'the same bytes');
    });
  }
});
