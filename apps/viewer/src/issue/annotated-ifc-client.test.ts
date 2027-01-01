/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The annotated IFC is written off the main thread: "Export IFC with annotations" on the committed FZK model goes to
 * the worker, which writes the copy the page writes; the open model keeps its bytes, and one held compressed in blocks
 * goes as its blocks, never read whole on the page; a worker that fails or goes silent is ended and the page writes it.
 */
import '@/test/setup-dom.js';
import { afterEach, beforeEach, describe, it, mock } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildAnnotatedIfc } from '@bimvoice/ifcsheet/annotated-ifc';
import { compressSource, compressSourceInPlace, contiguousSourceBytes, type IfcSourceBytes } from '@ifc-lite/parser';
import { useViewerStore } from '@/store';
import { addProjectView, resetProject, useProjectStore } from '@/project/project-store';
import { setAnnotatedIfcWorkerForTests } from './annotated-ifc-client';
import { answerAnnotatedIfc, type AnnotatedIfcRequest, type AnnotatedIfcWorker } from './annotated-ifc-work';
import { runAnnotatedIfc } from './annotated-ifc';

const FZK = new Uint8Array(readFileSync(new URL('../test/__fixtures__/AC20-FZK-Haus.ifc', import.meta.url)));
const GROUND = '2eyxpyOx95m90jmsXLOuR0';

/** What passed between the page and the worker, and how often the page wrote the copy itself. */
interface Log { requests: AnnotatedIfcRequest[]; ended: number; pageWrites: number }

/** A worker in this process, given the buffers as a real one is, answering on later tasks. */
function installWorker(mode: 'works' | 'fails' | 'silent' = 'works'): Log {
  const log: Log = { requests: [], ended: 0, pageWrites: 0 };
  const make = (): AnnotatedIfcWorker => {
    let over = false;
    const w: AnnotatedIfcWorker = {
      onmessage: null,
      onerror: null,
      terminate: () => { over = true; log.ended++; },
      postMessage(message, transfer) {
        const request = structuredClone(message, { transfer });
        log.requests.push(request);
        if (mode === 'silent') return;
        setTimeout(() => {
          if (mode === 'fails') return void w.onerror?.({ message: 'the worker script failed' });
          w.onmessage?.({ data: { started: true } });
          void answerAnnotatedIfc(request).then((reply) => { if (!over) w.onmessage?.({ data: structuredClone(reply) }); });
        }, 0);
      },
    };
    return w;
  };
  restore = setAnnotatedIfcWorkerForTests({
    worker: make,
    onPage: (source, annotations) => { log.pageWrites++; return buildAnnotatedIfc({ ...annotations, source: source.materialize() }); },
    startMs: mode === 'silent' ? 20 : undefined,
  });
  return log;
}

const openModel = (source: IfcSourceBytes) =>
  useViewerStore.setState({ models: new Map([['m1', { name: 'AC20-FZK-Haus.ifc', visible: true, ifcDataStore: { source } }]]) } as never);

/** The copy without what differs between any two: the moment it was written, and the new entities' random GlobalIds (the model's own stay). */
const OWN = new Set(new TextDecoder().decode(FZK).match(/'[0-9A-Za-z_$]{22}'/g));
const undated = (bytes: Uint8Array): string => new TextDecoder().decode(bytes)
  .replace(/\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?Z?/, 'NOW')
  .replace(/'[0-9A-Za-z_$]{22}'/g, (id) => (OWN.has(id) ? id : 'NEW'));

let restore: (() => void) | null = null;
beforeEach(() => {
  resetProject();
  const view = addProjectView({ kind: 'plan', name: 'Ground floor', level: { name: 'Ground floor', elevation: 0, storeyGlobalIds: [GROUND] }, cutHeight: 1.2, scale: 100 } as never);
  useProjectStore.setState({ drafts: [{ id: 't1', viewId: view, layerId: '0', shape: { type: 'text', p: { x: 1, y: -1 }, text: 'Written off the page', height: 0.25, rotation: 0 }, params: {} }] } as never);
  openModel(contiguousSourceBytes(FZK.slice()));
});
afterEach(() => {
  restore?.();
  restore = null;
  mock.restoreAll();
  useViewerStore.setState({ models: new Map() } as never);
  resetProject();
});

describe('Export IFC with annotations, off the main thread', () => {
  it('is written by the worker, the copy the page would write, and the open model keeps its bytes', async () => {
    const log = installWorker();
    const run = await runAnnotatedIfc();
    assert.equal(run.files.length, 1, run.lines.map((l) => l.key).join());
    assert.deepEqual([log.requests.length, log.ended, log.pageWrites], [1, 1, 0], 'the worker wrote it and was ended; the page did not');
    const text = undated(run.files[0].bytes);
    assert.ok(text.includes("IFCTEXTLITERALWITHEXTENT('Written off the page'"), 'the annotation is in the copy');
    const page = await buildAnnotatedIfc({ ...log.requests[0].annotations, source: FZK });
    assert.equal(text === undated(page.bytes), true, 'the same copy as the page writes');
    const kept = useViewerStore.getState().models.get('m1')!.ifcDataStore!.source.materialize();
    assert.ok(Buffer.from(kept).equals(Buffer.from(FZK)), 'the model was copied, not given away');
  });

  it('hands a model held compressed in blocks over as its blocks, never read whole on the page', async () => {
    const source = contiguousSourceBytes(FZK.slice());
    assert.ok(compressSourceInPlace(source, compressSource(FZK, 64 * 1024)));
    const readWhole = mock.method(source, 'materialize');
    openModel(source);
    const log = installWorker();
    const run = await runAnnotatedIfc();
    assert.equal(run.files.length, 1, run.lines.map((l) => l.key).join());
    assert.equal(readWhole.mock.callCount(), 0);
    assert.ok('kind' in log.requests[0].source && log.requests[0].source.kind === 'blocked');
    assert.ok(undated(run.files[0].bytes).includes('Written off the page'));
  });

  for (const mode of ['fails', 'silent'] as const) {
    it(`is written by the page when the worker ${mode === 'fails' ? 'fails' : 'says nothing'}, which is said once`, async () => {
      const warned = mock.method(console, 'warn', () => {});
      const log = installWorker(mode);
      const run = await runAnnotatedIfc();
      assert.equal(run.files.length, 1, run.lines.map((l) => l.key).join());
      assert.deepEqual([log.requests.length, log.ended, log.pageWrites], [1, 1, 1]);
      assert.equal(warned.mock.calls.filter((c) => String(c.arguments[0]).startsWith('[issue] the worker for the annotated IFC')).length, 1);
      assert.ok(undated(run.files[0].bytes).includes('Written off the page'));
    });
  }
});
