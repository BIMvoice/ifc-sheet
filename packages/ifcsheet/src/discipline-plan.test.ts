/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * What the engine leaves out of a discipline plan: the facts it reads off a parsed file (a wall exported as parts is its host's
 * facts, a window knows the roof slab its opening is in) and the drawing left once the omitted elements are taken out. That the
 * app keeps the same elements is `discipline-plans.engine.parity.test.ts` in the viewer; its own reading of this file is
 * `discipline-omits.test.ts` there.
 */

import { beforeAll, describe, expect, it } from 'vitest';
import type { Drawing2D, DrawingLine, DrawingPolygon } from '@ifc-lite/drawing-2d';
import { IfcParser, type IfcDataStore } from '@ifc-lite/parser';
import { boundsKept, disciplineOmits, drawingWithout, factsOf } from './discipline-plan.js';
import { storeFactsReader } from './discipline-store-facts.js';
import type { DisciplineId, PlanProjectView } from './document.js';

const IFC = `ISO-10303-21;
HEADER;FILE_DESCRIPTION((''),'2;1');FILE_NAME('omits.ifc','',(''),(''),'','','');FILE_SCHEMA(('IFC4'));ENDSEC;
DATA;
#1=IFCPROJECT('0Proj00000000000000001',$,'P',$,$,$,$,$,$);
#2=IFCSITE('0Site00000000000000001',$,'S',$,$,$,$,$,.ELEMENT.,$,$,$,$,$);
#3=IFCBUILDING('0Bldg00000000000000001',$,'B',$,$,$,$,$,.ELEMENT.,$,$,$);
#10=IFCBUILDINGSTOREY('0Stor00000000000000001',$,'Level 1',$,$,$,$,$,.ELEMENT.,0.);
#4=IFCRELAGGREGATES('0Agg000000000000000001',$,$,$,#1,(#2));
#5=IFCRELAGGREGATES('0Agg000000000000000002',$,$,$,#2,(#3));
#6=IFCRELAGGREGATES('0Agg000000000000000003',$,$,$,#3,(#10));
#20=IFCWALL('0Wall00000000000000001',$,'Bearing wall',$,$,$,$,$,.STANDARD.);
#21=IFCBUILDINGELEMENTPART('0Part00000000000000001',$,'Bearing skin',$,$,$,$,$,.NOTDEFINED.);
#22=IFCRELAGGREGATES('0Agg000000000000000004',$,$,$,#20,(#21));
#23=IFCPROPERTYSINGLEVALUE('LoadBearing',$,IFCBOOLEAN(.T.),$);
#24=IFCPROPERTYSET('0Pset00000000000000001',$,'Pset_WallCommon',$,(#23));
#25=IFCRELDEFINESBYPROPERTIES('0Rdp000000000000000001',$,$,$,(#20),#24);
#30=IFCWALL('0Wall00000000000000002',$,'Partition',$,$,$,$,$,.STANDARD.);
#31=IFCBUILDINGELEMENTPART('0Part00000000000000002',$,'Partition skin',$,$,$,$,$,.NOTDEFINED.);
#32=IFCRELAGGREGATES('0Agg000000000000000005',$,$,$,#30,(#31));
#33=IFCPROPERTYSINGLEVALUE('LoadBearing',$,IFCBOOLEAN(.F.),$);
#34=IFCPROPERTYSET('0Pset00000000000000002',$,'Pset_WallCommon',$,(#33));
#35=IFCRELDEFINESBYPROPERTIES('0Rdp000000000000000002',$,$,$,(#30),#34);
#50=IFCSLAB('0Slab00000000000000001',$,'Roof slab',$,$,$,$,$,.ROOF.);
#51=IFCOPENINGELEMENT('0Open00000000000000001',$,'Opening',$,$,$,$,$,.OPENING.);
#52=IFCRELVOIDSELEMENT('0Void00000000000000001',$,$,$,#50,#51);
#60=IFCWINDOW('0Wind00000000000000001',$,'Skylight',$,$,$,$,$,$,$,.NOTDEFINED.,.NOTDEFINED.,$);
#61=IFCRELFILLSELEMENT('0Fill00000000000000001',$,$,$,#51,#60);
#40=IFCRELCONTAINEDINSPATIALSTRUCTURE('0Cont00000000000000001',$,$,$,(#20,#30,#50,#60),#10);
ENDSEC;
END-ISO-10303-21;
`;

const LEVEL = { name: 'Level 1', elevation: 0, storeyGlobalIds: ['0Stor00000000000000001'] };
const planOf = (discipline?: DisciplineId): PlanProjectView => ({ id: 'v', kind: 'plan', name: 'p', createdAt: 0, level: LEVEL, cutHeight: 1.2, ...(discipline ? { discipline } : {}) });

describe('the facts of a parsed file, asked by a discipline plan', () => {
  let store: IfcDataStore;
  beforeAll(async () => {
    store = await new IfcParser().parseColumnar(new TextEncoder().encode(IFC).buffer as ArrayBuffer, { disableWorkerScan: true });
  });
  const omits = (discipline: DisciplineId, id: number) => disciplineOmits(planOf(discipline), [LEVEL], storeFactsReader(store))!(id);

  it('a structural plan keeps the load-bearing wall and its part, and leaves out the partition and its part', () => {
    expect([20, 21, 30, 31].map((id) => omits('structural', id))).toEqual([false, false, true, true]);
  });

  it('a structural plan of another storey leaves the wall out', () => {
    const upper = { name: 'Level 2', elevation: 3, storeyGlobalIds: [] };
    const other = disciplineOmits({ ...planOf('structural'), level: upper }, [LEVEL, upper], storeFactsReader(store))!;
    expect(other(20)).toBe(true);
  });

  it('reads no property sets of what its storey or its class already leaves out: that is most of a large model', () => {
    const upper = { name: 'Level 2', elevation: 3, storeyGlobalIds: [] };
    const read: string[] = [];
    const facts = (className: string, storey: number) => factsOf({
      className: () => className, attribute: () => '', typePropertySets: () => [],
      propertySets: () => { read.push(`${className} ${storey}`); return []; },
    }, storey, '', null);
    const elements = [facts('IfcWall', 0), facts('IfcWall', 3), facts('IfcColumn', 3), facts('IfcDoor', 3)];
    const other = disciplineOmits({ ...planOf('structural'), level: upper }, [LEVEL, upper], (id) => elements[id])!;
    expect(elements.map((_e, id) => other(id))).toEqual([true, true, false, true]);
    other(1);
    expect(read).toEqual(['IfcWall 3', 'IfcColumn 3']);
  });

  it('a roof plan keeps the roof slab and the window in its opening, and leaves the walls out', () => {
    expect([50, 60, 20].map((id) => omits('roof', id))).toEqual([false, false, true]);
  });

  it('a plan without a discipline and a section leave nothing out', () => {
    expect(disciplineOmits(planOf(), [LEVEL], () => null)).toBeUndefined();
    expect(disciplineOmits({ id: 's', kind: 'section', name: 's', createdAt: 0, plane: { axis: 'front', offset: 0, flipped: false } }, [LEVEL], () => null)).toBeUndefined();
  });

  it('keeps what no model knows', () => {
    expect(disciplineOmits(planOf('structural'), [LEVEL], () => null)!(7)).toBe(false);
  });
});

describe('a drawing without the omitted elements', () => {
  const line = (entityId: number, x: number): DrawingLine => ({ line: { start: { x, y: 0 }, end: { x, y: 2 } }, category: 'cut', visibility: 'visible', entityId, ifcType: 'IfcWall', modelIndex: 0, depth: 0 });
  const face = (entityId: number, x: number): DrawingPolygon => ({ polygon: { outer: [{ x, y: 0 }, { x: x + 1, y: 0 }, { x: x + 1, y: 2 }], holes: [] }, entityId, ifcType: 'IfcWall', modelIndex: 0, isCut: true });
  const drawing = {
    lines: [line(1, 0), line(2, 10)], cutPolygons: [face(1, 0), face(2, 10)], projectionPolygons: [face(1, 0), face(2, 10)], layerBaseCutPolygons: [face(1, 0), face(2, 10)],
    bounds: { min: { x: 0, y: 0 }, max: { x: 11, y: 2 } },
  } as unknown as Drawing2D;

  it('drops their lines and faces and is framed on what is left', () => {
    const left = drawingWithout(drawing, (id) => id === 2);
    for (const rows of [left.lines, left.cutPolygons, left.projectionPolygons, left.layerBaseCutPolygons!]) expect(rows.map((r) => r.entityId)).toEqual([1]);
    expect(left.bounds).toEqual({ min: { x: 0, y: 0 }, max: { x: 1, y: 2 } });
  });

  it('keeps its frame when nothing is left', () => {
    expect(boundsKept(drawing, () => true)).toBeNull();
    expect(drawingWithout(drawing, () => true)).toMatchObject({ lines: [], cutPolygons: [], bounds: drawing.bounds });
  });
});
