/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * A plan that leaves an element out (a structural plan its partitions, a foundation plan the walls above ground) draws nothing of it: not
 * its cut and lines, and not the hatches and membrane lines of its materials either. The demo's foundation plan was only the hatching of
 * walls it leaves out. Two walls of concrete, a foil and mineral wool stand end to end, one load-bearing, one not, read from a parsed model.
 */

import '@/test/setup-dom.js';
import { after, afterEach, before, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { Drawing2D, DrawingLine, DrawingPolygon } from '@ifc-lite/drawing-2d';
import { IfcParser } from '@ifc-lite/parser';
import { cleanup, render } from '@/test/render.js';
import { useViewerStore } from '@/store';
import { resetProject, useProjectStore } from '@/project/project-store';
import { useViewDrawings } from '@/project/view-drawings';
import type { StyledDrawing } from '@/project/view-graphics';
import type { DisciplineId } from '@/project/discipline-views';
import type { PlanProjectView, ProjectSheet, SheetViewport } from '@/project/types';
import { DraftingView } from '../drafting/DraftingView.js';
import { useSheetContent, type SheetContent } from './useSheetContent.js';

const BEARING = 20, PARTITION = 30, CONCRETE = 70, WOOL = 72;

const IFC = `ISO-10303-21;
HEADER;FILE_DESCRIPTION((''),'2;1');FILE_NAME('layers.ifc','',(''),(''),'','','');FILE_SCHEMA(('IFC4'));ENDSEC;
DATA;
#1=IFCPROJECT('0Proj00000000000000001',$,'P',$,$,$,$,$,$);
#2=IFCSITE('0Site00000000000000001',$,'S',$,$,$,$,$,.ELEMENT.,$,$,$,$,$);
#3=IFCBUILDING('0Bldg00000000000000001',$,'B',$,$,$,$,$,.ELEMENT.,$,$,$);
#10=IFCBUILDINGSTOREY('0Stor00000000000000001',$,'Level 1',$,$,$,$,$,.ELEMENT.,0.);
#4=IFCRELAGGREGATES('0Agg000000000000000001',$,$,$,#1,(#2));
#5=IFCRELAGGREGATES('0Agg000000000000000002',$,$,$,#2,(#3));
#6=IFCRELAGGREGATES('0Agg000000000000000003',$,$,$,#3,(#10));
#20=IFCWALL('0Wall00000000000000001',$,'Bearing wall',$,$,$,$,$,.STANDARD.);
#23=IFCPROPERTYSINGLEVALUE('LoadBearing',$,IFCBOOLEAN(.T.),$);
#24=IFCPROPERTYSET('0Pset00000000000000001',$,'Pset_WallCommon',$,(#23));
#25=IFCRELDEFINESBYPROPERTIES('0Rdp000000000000000001',$,$,$,(#20),#24);
#30=IFCWALL('0Wall00000000000000002',$,'Partition',$,$,$,$,$,.STANDARD.);
#33=IFCPROPERTYSINGLEVALUE('LoadBearing',$,IFCBOOLEAN(.F.),$);
#34=IFCPROPERTYSET('0Pset00000000000000002',$,'Pset_WallCommon',$,(#33));
#35=IFCRELDEFINESBYPROPERTIES('0Rdp000000000000000002',$,$,$,(#30),#34);
#40=IFCRELCONTAINEDINSPATIALSTRUCTURE('0Cont00000000000000001',$,$,$,(#20,#30),#10);
#70=IFCMATERIAL('Concrete C25/30',$,$);
#71=IFCMATERIAL('Vapour barrier',$,$);
#72=IFCMATERIAL('Mineral wool',$,$);
#80=IFCMATERIALLAYER(#70,0.2,$,$,$,$,$);
#81=IFCMATERIALLAYER(#71,0.0002,$,$,$,$,$);
#82=IFCMATERIALLAYER(#72,0.1,$,$,$,$,$);
#83=IFCMATERIALLAYERSET((#80,#81,#82),'Wall',$);
#84=IFCMATERIALLAYERSETUSAGE(#83,.AXIS2.,.POSITIVE.,0.,$);
#85=IFCRELASSOCIATESMATERIAL('0Mat000000000000000001',$,$,$,(#20,#30),#84);
ENDSEC;
END-ISO-10303-21;
`;

const band = (entityId: number, materialId: number, x0: number, x1: number, y0: number, y1: number): DrawingPolygon => ({
  polygon: { outer: [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }], holes: [] }, entityId, ifcType: 'IfcWall', modelIndex: 0, isCut: true, materialId,
});
const line = (entityId: number, ax: number, ay: number, bx: number, by: number): DrawingLine => ({
  line: { start: { x: ax, y: ay }, end: { x: bx, y: by } }, category: 'cut', visibility: 'visible', entityId, ifcType: 'IfcWall', modelIndex: 0, depth: 0,
});
/** The outline of a wall from `x0` to `x1` and the line between its layers. */
const outline = (id: number, x0: number, x1: number) => [line(id, x0, 0, x1, 0), line(id, x0, 0.3, x1, 0.3), line(id, x0, 0.2, x1, 0.2), line(id, x0, 0, x0, 0.3), line(id, x1, 0, x1, 0.3)];
const walls = (id: number, x0: number, x1: number) => [band(id, CONCRETE, x0, x1, 0, 0.2), band(id, WOOL, x0, x1, 0.2, 0.3)];
const drawing = {
  cutPolygons: [...walls(BEARING, 0, 4), ...walls(PARTITION, 4, 8)], lines: [...outline(BEARING, 0, 4), ...outline(PARTITION, 4, 8)], projectionPolygons: [],
  bounds: { min: { x: 0, y: 0 }, max: { x: 8, y: 0.3 } }, config: { plane: { axis: 'y', position: 1.2, flipped: false } },
} as unknown as Drawing2D;

const LEVEL = { name: 'Level 1', elevation: 0, storeyGlobalIds: ['0Stor00000000000000001'] };
const planOf = (discipline?: DisciplineId) =>
  ({ id: 'p', kind: 'plan', name: 'Plan', createdAt: 0, scale: 20, level: LEVEL, cutHeight: 1.2, graphics: { detailLevel: 'fine' }, ...(discipline ? { discipline } : {}) }) as PlanProjectView;
const vp: SheetViewport = { id: 'vp', viewId: 'p', x: 150, y: 150, scale: 20, width: 0, height: 0, center: null };
const sheet: ProjectSheet = { id: 's', number: 'A-101', name: 'Plans', createdAt: 0, paper: 'A2', orientation: 'landscape', viewports: [vp] };

let hook: SheetContent | null = null;
function Harness() {
  hook = useSheetContent(sheet);
  return null;
}

function show(discipline?: DisciplineId): void {
  useProjectStore.setState({ views: [planOf(discipline)], sheets: [sheet], levels: [LEVEL] });
  useViewDrawings.setState({ byView: { p: { drawing, status: 'ready', progress: 100, phase: '', error: null } } });
}
/** What the sheet draws of the plan. */
function onSheet(discipline?: DisciplineId): StyledDrawing {
  show(discipline);
  render(<Harness />);
  assert.ok(hook);
  const drawn = hook.content(vp).drawing;
  assert.ok(drawn, 'the plan is drawn');
  return drawn as StyledDrawing;
}
const xs = (shapes: StyledDrawing['membranes']) => (shapes ?? []).map((s) => (s.type === 'line' ? [s.a.x, s.b.x].sort((a, b) => a - b).join('-') : s.type)).sort();

const loaded = useViewerStore.getState().models;
before(async () => {
  const ds = await new IfcParser().parseColumnar(new TextEncoder().encode(IFC).buffer as ArrayBuffer, { disableWorkerScan: true });
  useViewerStore.setState({ models: new Map([['m', { id: 'm', name: 'm', ifcDataStore: ds, visible: true, idOffset: 0, maxExpressId: 100 }]]) } as never);
});
after(() => useViewerStore.setState({ models: loaded }));
beforeEach(() => resetProject());
afterEach(() => {
  cleanup();
  hook = null;
  useViewDrawings.setState({ byView: {} });
});

describe('a plan draws no material of an element it leaves out', () => {
  it('a plain plan hatches both walls and draws the foil of each', () => {
    const drawn = onSheet();
    assert.deepEqual(drawn.materialHatches?.map((h) => h.entityId), [BEARING, BEARING, PARTITION, PARTITION]);
    assert.deepEqual(xs(drawn.membranes), ['0-4', '4-8']);
  });

  it('a structural plan hatches the load-bearing wall only', () => {
    assert.deepEqual(onSheet('structural').materialHatches?.map((h) => h.entityId), [BEARING, BEARING]);
  });

  it('and draws the foil of that wall only', () => {
    assert.deepEqual(xs(onSheet('structural').membranes), ['0-4']);
  });

  it('and closes that wall where it met the partition: the line between two pieces of one material is no longer inside it', () => {
    const ends = (d: StyledDrawing) => d.lines.filter((l) => l.entityId === BEARING && l.line.start.x === 4 && l.line.end.x === 4).length;
    assert.deepEqual([ends(onSheet()), (cleanup(), ends(onSheet('structural')))], [0, 1]);
  });

  it('a foundation plan with nothing to draw has no hatch and no foil', () => {
    const drawn = onSheet('foundation');
    assert.deepEqual([drawn.cutPolygons.length, drawn.lines.length, drawn.materialHatches?.length ?? 0, drawn.membranes?.length ?? 0], [0, 0, 0, 0]);
  });

  it('nor has the plan\'s own drawing tab', () => {
    const foils = (discipline?: DisciplineId) => {
      show(discipline);
      // The tab draws its foils as one path, a stroke each.
      const strokes = render(<DraftingView view={planOf(discipline)} />).querySelector('svg[data-membranes] path')?.getAttribute('d')?.match(/M/g)?.length ?? 0;
      cleanup();
      return strokes;
    };
    assert.deepEqual([foils(), foils('structural'), foils('foundation')], [2, 1, 0]);
  });
});
