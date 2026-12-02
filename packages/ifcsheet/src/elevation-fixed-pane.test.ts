/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * #965: an elevation of a model made in Bonsai showed an X across window panes. A window with no joinery type is drawn as the plain window
 * of its measured box (#651), one fixed light, and the 'handle' convention crossed a fixed light as the window makers' sketches do. A fixed
 * or unknown pane is blank on an elevation and a section. The model is written here as Bonsai writes one: a lining and a pane as
 * triangulated face sets, the type's IfcWindowPanelProperties stating each IFC4 operation.
 */

import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import { defaultWindowSpec, type JoinerySpec, type PanelOperation } from '@ifc-lite/create';
import { generateDefaultSet, type DefaultSet } from './default-set.js';
import { generateViewDrawings, openModel, type OpenedModel } from './headless.js';
import { DEFAULT_JOINERY_MAPPING } from './joinery-mapping.js';
import { viewOpeningSymbols } from './plan-openings.js';
import type { DraftShape } from './draft-types.js';
import type { OpeningSymbol } from './opening-symbols.js';

const WASM = fileURLToPath(new URL('../../wasm/pkg/ifc-lite_bg.wasm', import.meta.url));
const missing = !existsSync(WASM) && !process.env.CI ? 'wasm bundle not built: run `pnpm build:wasm:fetch`' : null;
if (missing) console.warn(`[ifcsheet] skipping the fixed pane elevation test: ${missing}`);

type P = { x: number; y: number };
type V3 = [number, number, number];
type Mesh = { points: V3[]; faces: V3[] };

/** IFC4 IfcWindowPanelOperationEnum. */
const OPERATIONS = [
  'SIDEHUNGRIGHTHAND', 'SIDEHUNGLEFTHAND', 'TILTANDTURNRIGHTHAND', 'TILTANDTURNLEFTHAND', 'TOPHUNG', 'BOTTOMHUNG', 'PIVOTHORIZONTAL',
  'PIVOTVERTICAL', 'SLIDINGHORIZONTAL', 'SLIDINGVERTICAL', 'REMOVABLECASEMENT', 'FIXEDCASEMENT', 'OTHEROPERATION', 'NOTDEFINED',
] as const;

/** A box as a closed triangulated solid, 1-based faces. */
function box(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number): Mesh {
  return {
    points: [[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]],
    faces: [[1, 3, 2], [1, 4, 3], [5, 6, 7], [5, 7, 8], [1, 2, 6], [1, 6, 5], [2, 3, 7], [2, 7, 6], [3, 4, 8], [3, 8, 7], [4, 1, 5], [4, 5, 8]],
  };
}

const W = 0.9, H = 1.2, D = 0.1, F = 0.06;
const LINING = [box(0, 0, 0, F, D, H), box(W - F, 0, 0, W, D, H), box(F, 0, 0, W - F, D, F), box(F, 0, H - F, W - F, D, H)];
const PANE: V3[] = [[F, D / 2, F], [W - F, D / 2, F], [W - F, D / 2, H - F], [F, D / 2, H - F]];

/** How a pane can be meshed: its diagonals must not print whichever way the exporter cuts it. */
const PANES: Record<string, Mesh> = {
  'thin box': box(F, D / 2 - 0.006, F, W - F, D / 2 + 0.006, H - F),
  'one face of two triangles': { points: PANE, faces: [[1, 2, 3], [1, 3, 4]] },
  'two faces with one diagonal': { points: PANE, faces: [[1, 2, 3], [1, 3, 4], [1, 3, 2], [1, 4, 3]] },
  'two faces with one diagonal in turn': { points: PANE, faces: [[1, 2, 3], [1, 3, 2], [1, 3, 4], [1, 4, 3]] },
  'two faces with crossed diagonals': { points: PANE, faces: [[1, 2, 3], [1, 3, 4], [2, 1, 4], [2, 4, 3]] },
  'a fan of four': { points: [...PANE, [W / 2, D / 2, H / 2]], faces: [[1, 2, 5], [2, 3, 5], [3, 4, 5], [4, 1, 5]] },
  'a vertex per triangle': { points: [PANE[0], PANE[1], PANE[2], PANE[0], PANE[2], PANE[3]], faces: [[1, 2, 3], [4, 5, 6]] },
};

const num = (n: number): string => n.toFixed(6).replace(/0+$/, '');
const guid = (n: number): string => `3winx965${String(n).padStart(14, '0')}`;

interface Case { name: string; operation: string; pane: Mesh }

/** One storey with a row of windows facing south, each with a type of its own that states `operation`. */
function bonsaiModel(cases: readonly Case[]): string {
  const rows: string[] = [];
  const add = (body: string): number => { rows.push(`#${rows.length + 1}=${body};`); return rows.length; };
  let roots = 0;
  const root = (): string => `'${guid(++roots)}',$`;
  const list = (ids: readonly number[]): string => ids.map((i) => `#${i}`).join(',');
  const xyz = (p: V3): string => `(${p.map(num).join(',')})`;
  const units = [add('IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.)'), add('IFCSIUNIT(*,.PLANEANGLEUNIT.,$,.RADIAN.)')];
  const unit = add(`IFCUNITASSIGNMENT((${list(units)}))`);
  const up = add('IFCDIRECTION((0.,0.,1.))'), x = add('IFCDIRECTION((1.,0.,0.))');
  const at = (p: V3): number => { const o = add(`IFCCARTESIANPOINT(${xyz(p)})`); return add(`IFCAXIS2PLACEMENT3D(#${o},#${up},#${x})`); };
  const origin = at([0, 0, 0]);
  const context = add(`IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05,#${origin},$)`);
  const body = add(`IFCGEOMETRICREPRESENTATIONSUBCONTEXT('Body','Model',*,*,*,*,#${context},$,.MODEL_VIEW.,$)`);
  const project = add(`IFCPROJECT(${root()},'Panes',$,$,$,$,(#${context}),#${unit})`);
  const place = (p: V3, parent?: number): number => { const a = at(p); return add(`IFCLOCALPLACEMENT(${parent ? `#${parent}` : '$'},#${a})`); };
  const sitePlace = place([0, 0, 0]), buildingPlace = place([0, 0, 0], sitePlace), storeyPlace = place([0, 0, 0], buildingPlace);
  const site = add(`IFCSITE(${root()},'Site',$,$,#${sitePlace},$,$,.ELEMENT.,$,$,$,$,$)`);
  const building = add(`IFCBUILDING(${root()},'Building',$,$,#${buildingPlace},$,$,.ELEMENT.,$,$,$)`);
  const storey = add(`IFCBUILDINGSTOREY(${root()},'Level 0',$,$,#${storeyPlace},$,$,.ELEMENT.,0.)`);
  for (const [whole, part] of [[project, site], [site, building], [building, storey]]) add(`IFCRELAGGREGATES(${root()},$,$,#${whole},(#${part}))`);
  const operator = add(`IFCCARTESIANTRANSFORMATIONOPERATOR3D($,$,#${add('IFCCARTESIANPOINT((0.,0.,0.))')},1.,$)`);
  const windows = cases.map((c, i) => {
    const sets = [...LINING, c.pane].map((m) => {
      const points = add(`IFCCARTESIANPOINTLIST3D((${m.points.map(xyz).join(',')}))`);
      return add(`IFCTRIANGULATEDFACESET(#${points},$,$,(${m.faces.map((f) => `(${f.join(',')})`).join(',')}),$)`);
    });
    const mapped = add(`IFCSHAPEREPRESENTATION(#${body},'Body','Tessellation',(${list(sets)}))`);
    const map = add(`IFCREPRESENTATIONMAP(#${origin},#${mapped})`);
    const lining = add(`IFCWINDOWLININGPROPERTIES(${root()},$,$,0.1,0.06,$,$,$,$,$,$,$,$,$,$)`);
    const panel = add(`IFCWINDOWPANELPROPERTIES(${root()},$,$,.${c.operation}.,.NOTDEFINED.,0.035,0.035,$)`);
    const type = add(`IFCWINDOWTYPE(${root()},'WT${i}',$,$,(#${lining},#${panel}),(#${map}),$,$,.WINDOW.,.SINGLE_PANEL.,.F.,$)`);
    const item = add(`IFCMAPPEDITEM(#${map},#${operator})`);
    const shape = add(`IFCPRODUCTDEFINITIONSHAPE($,$,(#${add(`IFCSHAPEREPRESENTATION(#${body},'Body','MappedRepresentation',(#${item}))`)}))`);
    const window = add(`IFCWINDOW(${root()},'${c.name}',$,$,#${place([i * 1.5, 0, 0.9], storeyPlace)},#${shape},$,${num(H)},${num(W)},.WINDOW.,.SINGLE_PANEL.,$)`);
    add(`IFCRELDEFINESBYTYPE(${root()},$,$,(#${window}),#${type})`);
    return window;
  });
  add(`IFCRELCONTAINEDINSPATIALSTRUCTURE(${root()},$,$,(${list(windows)}),#${storey})`);
  const header = "FILE_DESCRIPTION(('ViewDefinition[DesignTransferView]'),'2;1');\nFILE_NAME('panes.ifc','2026-12-01T00:00:00',(''),(''),'hand-written','hand-written','');\nFILE_SCHEMA(('IFC4'));";
  return `ISO-10303-21;\nHEADER;\n${header}\nENDSEC;\nDATA;\n${rows.join('\n')}\nENDSEC;\nEND-ISO-10303-21;\n`;
}

const CASES: Case[] = [
  ...OPERATIONS.map((operation) => ({ name: operation, operation, pane: PANES['thin box'] })),
  ...Object.entries(PANES).map(([name, pane]) => ({ name, operation: 'FIXEDCASEMENT', pane })),
];

/** Neither upright nor level. */
const slanted = (a: P, b: P): boolean => Math.abs(a.x - b.x) > 0.02 && Math.abs(a.y - b.y) > 0.02;
const segments = (shapes: readonly DraftShape[]): [P, P][] => shapes.flatMap((s): [P, P][] => {
  if (s.type !== 'polyline') return [];
  const pts = s.closed ? [...s.pts, s.pts[0]] : s.pts;
  return pts.slice(1).map((p, i) => [pts[i], p]);
});
const slantedIn = (s: OpeningSymbol): number => segments([...s.shapes, ...(s.dashed ?? [])]).filter(([a, b]) => slanted(a, b)).length;

describe.skipIf(missing !== null)('the pane of a window of a Bonsai model in elevation (#965)', () => {
  let model: OpenedModel;
  let set: DefaultSet;
  let drawings: Awaited<ReturnType<typeof generateViewDrawings>>;
  beforeAll(async () => {
    model = await openModel(new TextEncoder().encode(bonsaiModel(CASES)));
    set = generateDefaultSet(model, { now: 0 })!;
    drawings = await generateViewDrawings(set.document.views.filter((v) => v.kind === 'elevation'), model.buildingMeshes, set.levels, model.extent!);
  }, 120_000);

  const nameOf = (id: number): string => model.dataStore.entities.getName(id);
  /** The window symbols of the elevations, with every window drawn as `type` when one is given. */
  const symbols = (type?: JoinerySpec): OpeningSymbol[] => {
    const elements = type ? Object.fromEntries(model.buildingMeshes.map((m) => [model.dataStore.entities.getGlobalId(m.expressId), type.id!])) : {};
    const project = { joineryTypes: type ? [type] : [], joineryMapping: { ...DEFAULT_JOINERY_MAPPING, elements } };
    return [...drawings.values()].flatMap((d) => viewOpeningSymbols(model.buildingMeshes, d.config.plane, d, { live: { dataStore: model.dataStore, view: null }, project }, undefined));
  };
  const typed = (operation: PanelOperation): JoinerySpec => ({ ...defaultWindowSpec('One light'), id: 'one', width: W, height: H, columns: [1], rows: [1], panels: [{ col: 0, row: 0, operation }] });

  it('draws every window of the model, with its frame', () => {
    const drawn = symbols();
    for (const c of CASES) expect(drawn.filter((s) => nameOf(s.id) === c.name).length, c.name).toBeGreaterThan(0);
    for (const s of drawn) expect(s.shapes.length, nameOf(s.id)).toBeGreaterThanOrEqual(2);
  });

  it.each(CASES.map((c) => c.name))('%s: a window with no joinery type has no slanted line across its pane', (name) => {
    for (const s of symbols().filter((o) => nameOf(o.id) === name)) expect(slantedIn(s)).toBe(0);
  });

  it.each(Object.keys(PANES))('%s: the diagonals of the triangles of the pane are not projected', (name) => {
    const own = [...drawings.values()].flatMap((d) => d.lines.filter((l) => l.visibility !== 'hidden' && nameOf(l.entityId) === name));
    expect(own.length).toBeGreaterThan(0);
    expect(own.filter((l) => slanted(l.line.start, l.line.end))).toEqual([]);
  });

  it('a configured fixed light is blank too, and the operable ones have the lines of their operation', () => {
    const lines = (operation: PanelOperation) => new Set(symbols(typed(operation)).map(slantedIn));
    expect(lines('fixed')).toEqual(new Set([0]));
    // One triangle (two lines) for a hung sash; tilt and turn combines two triangles.
    for (const op of ['side-left', 'side-right', 'top-hung', 'bottom-hung'] as const) expect(lines(op), op).toEqual(new Set([2]));
    for (const op of ['tilt-turn-left', 'tilt-turn-right'] as const) expect(lines(op), op).toEqual(new Set([4]));
  });
});
