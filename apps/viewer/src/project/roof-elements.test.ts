/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Which meshes the app's plan takes for a roof (`roofTester`), read off a parsed model as the engine reads it
 * (`roofIdsOf`): an IfcRoof and its aggregated parts, an IfcSlab ROOF, not a floor slab.
 */

import { before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { IfcParser } from '@ifc-lite/parser';
import type { MeshData } from '@ifc-lite/geometry';
import { useViewerStore } from '@/store';
import { roofTester } from './roof-elements';

const IFC = `ISO-10303-21;
HEADER;FILE_DESCRIPTION((''),'2;1');FILE_NAME('roof.ifc','',(''),(''),'','','');FILE_SCHEMA(('IFC4'));ENDSEC;
DATA;
#1=IFCPROJECT('0Proj00000000000000001',$,'P',$,$,$,$,$,$);
#20=IFCROOF('0Roof00000000000000001',$,'Roof',$,$,$,$,$,.GABLE_ROOF.);
#21=IFCSLAB('0Slab00000000000000001',$,'Roof part',$,$,$,$,$,.NOTDEFINED.);
#22=IFCRELAGGREGATES('0Agg000000000000000001',$,$,$,#20,(#21));
#30=IFCSLAB('0Slab00000000000000002',$,'Dach-001',$,$,$,$,$,.ROOF.);
#40=IFCSLAB('0Slab00000000000000003',$,'Floor',$,$,$,$,$,.FLOOR.);
ENDSEC;
END-ISO-10303-21;
`;

const mesh = (expressId: number, ifcType: string) => ({ expressId, ifcType }) as MeshData;

before(async () => {
  const bytes = new TextEncoder().encode(IFC);
  const ds = await new IfcParser().parseColumnar(bytes.buffer as ArrayBuffer, { disableWorkerScan: true });
  useViewerStore.setState({ models: new Map([['m', { id: 'm', name: 'm', ifcDataStore: ds, visible: true, idOffset: 0, maxExpressId: 100 }]]) } as never);
});

describe('the roof elements of a plan', () => {
  it('are an IfcRoof, its aggregated parts and an IfcSlab ROOF', () => {
    const isRoof = roofTester();
    assert.equal(isRoof(mesh(20, 'IfcRoof')), true);
    assert.equal(isRoof(mesh(21, 'IfcSlab')), true);
    assert.equal(isRoof(mesh(30, 'IfcSlab')), true);
  });

  it('are not a floor slab', () => {
    assert.equal(roofTester()(mesh(40, 'IfcSlab')), false);
  });
});
