/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * What naming a model's generic elements reads of the file (`dxf-element-sublayers.ts`). The parser's `extractEntityAttributesOnDemand`
 * is never called (it is not for loops over a model's elements), and an element's record is read through the store's own entity reader
 * only where the entity table cannot answer: for an element whose type gives no name, once per element and model, however many sheets
 * and files are drawn. A model whose thousands of generic elements have a type reads no record at all.
 */

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { IfcDataStore } from '@ifc-lite/parser';
import { dxfSheetOptionsOf, elementSublayersOf, fileSublayerReads, genericElementIds, sublayersFrom } from './dxf-element-sublayers.js';
import { openModel } from './headless.js';

const onDemand = vi.hoisted(() => ({ calls: 0 }));
vi.mock('@ifc-lite/parser', async (importOriginal) => {
  const parser = await importOriginal<typeof import('@ifc-lite/parser')>();
  return {
    ...parser,
    // The real extractor, counted: every module of the engine that imports it gets this one.
    extractEntityAttributesOnDemand: (...args: Parameters<typeof parser.extractEntityAttributesOnDemand>) => {
      onDemand.calls += 1;
      return parser.extractEntityAttributesOnDemand(...args);
    },
  };
});

const FIXTURE = fileURLToPath(new URL('./__fixtures__/proxy-layers.ifc', import.meta.url));

/** `store` with every record read through its entity reader noted in `read`. A new object, so nothing read of `store` before is held for it. */
function counted(store: IfcDataStore, read: number[]): IfcDataStore {
  return { ...store, getEntity: (id: number) => { read.push(id); return store.getEntity(id); } } as IfcDataStore;
}

const HEAD = `ISO-10303-21;\nHEADER;\nFILE_DESCRIPTION(('typed proxies'),'2;1');\nFILE_NAME('t.ifc','2026-12-21T00:00:00',(''),(''),'','','');\nFILE_SCHEMA(('IFC4'));\nENDSEC;\nDATA;\n`;
/** A large model: `typed` proxies of one type named Duct, and `loose` more with no type and the ObjectType Pipe; no geometry. */
function typedModel(typed: number, loose: number): Uint8Array {
  const gid = (n: number) => `1${String(n).padStart(21, '0')}`;
  const ids = Array.from({ length: typed + loose }, (_, i) => 100 + i);
  const ref = (list: readonly number[]) => list.map((id) => `#${id}`).join(',');
  return new TextEncoder().encode(`${HEAD}#1=IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.);
#2=IFCUNITASSIGNMENT((#1));
#3=IFCPROJECT('${gid(1)}',$,'P',$,$,$,$,$,#2);
#6=IFCBUILDINGSTOREY('${gid(2)}',$,'Ground',$,$,$,$,$,.ELEMENT.,0.);
#60=IFCBUILDINGELEMENTPROXYTYPE('${gid(4)}',$,'Duct',$,$,$,$,$,$,.NOTDEFINED.);
${ids.map((id, i) => `#${id}=IFCBUILDINGELEMENTPROXY('${gid(id)}',$,'Segment ${i}',$,${i < typed ? '$' : "'Pipe'"},$,$,$,.NOTDEFINED.);`).join('\n')}
#50=IFCRELCONTAINEDINSPATIALSTRUCTURE('${gid(3)}',$,$,$,(${ref(ids)}),#6);
#51=IFCRELDEFINESBYTYPE('${gid(5)}',$,$,$,(${ref(ids.slice(0, typed))}),#60);
ENDSEC;\nEND-ISO-10303-21;\n`);
}

describe('naming a model\'s generic elements reads the file no more than it must', () => {
  beforeEach(() => { onDemand.calls = 0; });

  it('never calls the on-demand attribute extractor, and reads a record only for an element whose type gives no name', async () => {
    const read: number[] = [];
    const store = counted((await openModel(new Uint8Array(readFileSync(FIXTURE)), { geometry: false })).dataStore as IfcDataStore, read);
    onDemand.calls = 0;
    const found = elementSublayersOf(store);
    // The names are the ones the rule gives (the fixture's ids): the read is cheaper, not different.
    expect([...found].sort((a, b) => a[0] - b[0])).toEqual([[106, 'CHAIR'], [116, 'CHAIR'], [126, 'DESK'], [136, 'PLANTER'], [146, 'SHELF_A_B_60_40_OAK'], [156, 'LAMP']]);
    expect(onDemand.calls).toBe(0);
    // The two chairs have a type with a Name: their records are not read. The other five proxies are read once each; the sofa is no generic element.
    expect([...read].sort((a, b) => a - b)).toEqual([126, 136, 146, 156, 166]);
  });

  it('reads each record once a model, however many sheets and files are drawn', async () => {
    const read: number[] = [];
    const store = counted((await openModel(new Uint8Array(readFileSync(FIXTURE)), { geometry: false })).dataStore as IfcDataStore, read);
    elementSublayersOf(store);
    const once = read.length;
    expect(once).toBe(5);
    // Twenty sheets of a set, each asking every element for its sublayer.
    for (let sheet = 0; sheet < 20; sheet++) {
      const { sublayerOf } = dxfSheetOptionsOf({ layers: 'element', units: 'paper' }, store);
      for (const id of [106, 116, 126, 136, 146, 156, 166, 176]) sublayerOf?.(id);
    }
    // And the rule run again over the same reads, as the app does after an edit.
    sublayersFrom(genericElementIds(store), fileSublayerReads(store));
    expect(read.length).toBe(once);
    expect(onDemand.calls).toBe(0);
  });

  it('a model of 2000 elements that have a type reads no record; the three with no type are read once each', async () => {
    const read: number[] = [];
    const store = counted((await openModel(typedModel(2000, 3), { geometry: false })).dataStore as IfcDataStore, read);
    onDemand.calls = 0;
    const found = elementSublayersOf(store);
    expect(found.size).toBe(2003);
    expect(found.get(100)).toBe('DUCT');
    expect(found.get(2100)).toBe('PIPE');
    expect(onDemand.calls).toBe(0);
    expect([...read].sort((a, b) => a - b)).toEqual([2100, 2101, 2102]);
  });
});
