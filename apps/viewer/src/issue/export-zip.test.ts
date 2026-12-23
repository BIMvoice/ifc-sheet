/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The annotated IFC's ZIP and a terrain's `.ifczip` are written by the issue's ZIP worker and not on the page. Each is
 * byte for byte the archive the page wrote before (fflate's `zipSync` of the same files at the same moment, its call kept
 * here as it was): names, order, contents, compression and dates. A worker that fails or never answers is ended and the
 * export still comes out, the same; where the page cannot write it either, one sentence says which file and why.
 */

import '@/test/setup-dom.js';
import { afterEach, beforeEach, describe, it, mock } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { inProcessZipWorker, newZipLog, type ZipLog, type ZipWorkerOptions } from '@/test/issue-zip-worker-fixture.js';
import { landXmlToIfcArchive } from '@/lib/export/landXmlIfcImagery.js';
import { landXmlIfcSource } from '@/lib/export/landXmlIfcPlan.js';
import type { AppearancePlan } from '@/lib/appearance/planner-types.js';
import { drapeProjection } from '@/lib/terrain-imagery/drape-projection.js';
import { parseWorldFile } from '@/lib/terrain-imagery/georaster.js';
import { ORTHO, orthoPng, orthoTerrainDocument, orthoWorldFile } from '@/lib/terrain-imagery/synthetic-orthophoto.fixture.js';
import { deliverAnnotatedIfc } from './annotated-ifc.js';
import { zipIssueFiles, type IssueZip } from './issue-zip.js';
import { setIssueZipForTests } from './issue-zip-client.js';

const FZK = new Uint8Array(readFileSync(new URL('../test/__fixtures__/AC20-FZK-Haus.ifc', import.meta.url)));
/** The moment of the export: every file is dated to it, as fflate did by itself. */
const NOW = new Date(2026, 9, 25, 14, 31, 8);
const same = (a: Uint8Array, b: Uint8Array) => Buffer.from(a).equals(Buffer.from(b));

const files = [{ name: 'Haus annotated.ifc', bytes: FZK }];
const support = [
  { name: 'drawings/Secțiune A.svg', bytes: strToU8('<svg xmlns="http://www.w3.org/2000/svg"/>') },
  { name: 'layouts/A01 - Plans.svg', bytes: strToU8('<svg xmlns="http://www.w3.org/2000/svg"><text>A01</text></svg>') },
];

/** The annotated copy as the button hands it over: the bytes the browser is given to save. */
async function annotatedExport(): Promise<Uint8Array> {
  let saved: Blob | undefined;
  mock.method(URL, 'createObjectURL', (blob: Blob) => { saved = blob; return 'blob:export-zip-test'; });
  mock.method(HTMLAnchorElement.prototype, 'click', () => {});
  const name = await deliverAnnotatedIfc({ files, support, lines: [], done: true });
  assert.match(name ?? '', /\.zip$/);
  assert.ok(saved, 'a file was saved');
  return new Uint8Array(await saved.arrayBuffer());
}

/** A terrain with a draped picture; the planner adds nothing, as the ZIP is what is checked here. */
async function terrainExport(): Promise<Uint8Array> {
  const affine = parseWorldFile(orthoWorldFile());
  assert.ok(affine.ok);
  const projection = drapeProjection({ width: ORTHO.width, height: ORTHO.height, affine: affine.value, crs: ORTHO.crs, crsSource: 'ortho.prj', placement: 'world file' }, ORTHO.crs);
  assert.ok(projection.ok);
  const document = orthoTerrainDocument();
  const result = await landXmlToIfcArchive(document, landXmlIfcSource(document), { sourceFileName: 'terrain.xml', timestampMs: 0 }, 'terrain.ifc', {
    sourceName: 'ortho.png', source: 'file', placement: 'world file', imageCrs: ORTHO.crs, imageCrsSource: 'ortho.prj',
    projection: projection.value, reprojected: false, totalVertices: 105, coveredVertices: 67, displayedGsd: ORTHO.gsd,
    flatColour: [0.42, 0.62, 0.32], textureId: -1, image: { bytes: orthoPng(), mime: 'image/png', sha256: 'f'.repeat(64) },
  }, async (_source, request) => ({ created: [], edits: [], removed: [], exclusions: [], items: request.productIds.map(() => ({})) }) as unknown as AppearancePlan);
  assert.ok(result.status === 'exported' && result.content instanceof Uint8Array, 'an .ifczip');
  return result.content;
}

/** Each export with the call that wrote its ZIP on the page before, given the files that are in it. */
const exports: { what: string; run: () => Promise<Uint8Array>; before: (zip: Uint8Array) => Uint8Array; zipName: RegExp }[] = [
  {
    what: 'the annotated IFC', run: annotatedExport, zipName: /^Export IFC with annotations\.zip could not be written: /,
    before: () => zipSync(Object.fromEntries([...files, ...support].map((f) => [f.name, f.bytes]))),
  },
  {
    what: 'a terrain with its imagery', run: terrainExport, zipName: /^terrain\.ifczip could not be written: /,
    before: (zip) => {
      const content = strFromU8(unzipSync(zip)['terrain.ifc']);
      assert.match(content, /^ISO-10303-21;[\s\S]*IFCTRIANGULATEDIRREGULARNETWORK/);
      return zipSync({ 'terrain.ifc': [strToU8(content), { level: 6 }], 'ortho.png': [orthoPng(), { level: 0 }] });
    },
  },
];

let restore: (() => void) | null = null;
beforeEach(() => mock.timers.enable({ apis: ['Date'], now: NOW }));
afterEach(() => { restore?.(); restore = null; mock.timers.reset(); mock.restoreAll(); });

function withWorker(log: ZipLog, options: ZipWorkerOptions = {}, onPage: (zip: IssueZip) => Uint8Array = zipIssueFiles): () => number {
  let onPageCalls = 0;
  restore = setIssueZipForTests({
    worker: () => inProcessZipWorker(log, options),
    onPage: (zip) => { onPageCalls++; return onPage(zip); }, timeoutMs: options.silent ? 20 : 60_000, msPerMb: 0,
  });
  return () => onPageCalls;
}

for (const { what, run, before, zipName } of exports) {
  describe(`${what}, zipped off the main thread`, () => {
    it('is written by the worker, byte for byte the ZIP the page wrote', async () => {
      const log = newZipLog();
      const onPage = withWorker(log);
      const zip = await run();
      assert.deepEqual([log.requests.length, onPage(), log.ended], [1, 0, 1], 'by the worker, not the page, and the worker ended');
      assert.ok(same(zip, before(zip)), 'the same names, order, contents, compression and dates');
    });

    const failures: [string, ZipWorkerOptions][] = [
      ['fails', { fail: 'error' }], ['answers with an error', { fail: 'reply' }],
      ['never starts', { silent: 'before-start' }], ['goes silent at work', { silent: 'after-start' }],
    ];
    for (const [how, options] of failures) {
      it(`a worker that ${how} does not hold it: the same ZIP comes out`, async () => {
        mock.method(console, 'warn', () => {});
        const log = newZipLog();
        const onPage = withWorker(log, options);
        const zip = await run();
        assert.deepEqual([onPage(), log.ended], [1, 1], 'written on the page, the worker ended');
        assert.ok(same(zip, before(zip)));
      });
    }

    it('where it cannot be written at all, one sentence names the file and says why', async () => {
      mock.method(console, 'warn', () => {});
      withWorker(newZipLog(), { fail: 'reply' }, () => { throw new Error('Array buffer allocation failed'); });
      await assert.rejects(run(), (err: unknown) => err instanceof Error && zipName.test(err.message) && err.message.endsWith('Array buffer allocation failed'));
    });
  });
}
