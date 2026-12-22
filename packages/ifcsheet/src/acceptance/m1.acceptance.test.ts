/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The Milestone 1 acceptance set (#557): a fixed set of real models, and per model a headless check of what must be right on its plans,
 * sections and schedules. The models, their licences and what each one checks are listed in `docs/guide/acceptance-set.md`.
 *
 * Every figure below is the model's own: the door, window, room and storey counts are asserted against the parsed file first, then the
 * drawings are held to them. A figure that an empty or broken drawing would also produce (zero windows in a model with none) is not asserted.
 *
 * Models too large to commit are looked up by path and the suite skips them cleanly when absent (`pnpm fixtures` fetches the manifest's).
 */

import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import DxfParserModule from 'dxf-parser';
import type { DxfParser as DxfParserInstance } from 'dxf-parser';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Drawing2D } from '@ifc-lite/drawing-2d';
import { EXIT, run } from '../cli.js';
import { generateDefaultSet, type DefaultSet } from '../default-set.js';
import type { PlanProjectView } from '../document.js';
import { openingHostsOf } from '../opening-hosts.js';
import { generateViewDrawings, openModel, sheetGraphics, type OpenedModel } from '../headless.js';
import { planOpeningSymbols, viewOpeningSymbols } from '../plan-openings.js';
import { visibleEntities } from '../elevation-openings.js';
import { DEFAULT_JOINERY_MAPPING } from '../joinery-mapping.js';
import { resolveViewGraphics } from '../view-templates.js';
import { readRooms } from '../room-read.js';
import { roomSchedule } from '../room-schedule.js';
import { drawingRegisterRows } from '../drawing-register.js';
import { PROJECT_FILE_FORMAT, PROJECT_FILE_VERSION } from '../project-version.js';

const here = (path: string): string => fileURLToPath(new URL(path, import.meta.url));
const WASM = here('../../../wasm/pkg/ifc-lite_bg.wasm');
const DxfParser = DxfParserModule as unknown as new () => DxfParserInstance;

interface Case {
  name: string;
  /** Where the model is; a model under `tests/models` is fetched by `pnpm fixtures` and skipped when absent. */
  file: string;
  /** What the model holds, read from the file by `grep -c`-style counts of its entities. */
  storeys: string[];
  doors: number;
  windows: number;
  rooms: number;
  /** The default set's sheets, number and name, in order. */
  sheets: [string, string][];
  /** Plans whose cut passes through nothing (the storey is above or below what the model has there). */
  emptyPlans: string[];
  sections: number;
  /**
   * The least door symbols the four elevations draw: a door of the outside wall the elevation faces that states its operation. The elevations
   * are cut with hidden lines classified (#627), so a door behind a wall is not seen; the 8 and 2 counted before were inner doors seen
   * through the outer walls and doors seen from the far side of their own wall.
   */
  elevationDoorSymbols: number;
  /** Classes that some section must cut. */
  sectionCuts: string[];
  /** The GlobalIds of the doors and windows no plan draws, each for a reason given where it is listed; every other one must be drawn. */
  notDrawn: string[];
  /** Storeys with no plan of their own: the default set draws one plan per elevation (`sameElevation`), so a storey within 15 cm of a lower one shares its plan. */
  mergedLevels?: string[];
  /** Doors the plans draw by their cut or lines but give no symbol (a defect found by widening the set, listed in the PR for #557); the least symbols are lowered by this many. */
  doorsWithoutSymbol?: number;
  /** Doors the plans draw as part of another door's symbol, not as a symbol of their own (`door-pieces.ts`, #890, #900). */
  doorPieces?: number;
  /** The doors without a symbol, by the name they carry, as the most each name has: a lift door losing its only symbol raises its count. */
  doorsWithoutSymbolByName?: Record<string, number>;
  /** The level of the foundation plan in the starting set, of a model with footings or piles; absent for one with neither (no foundation plan). */
  foundationPlan?: string;
}

const models = (path: string): string => here(`../../../../tests/models/${path}`);
const SHEETS_3 = [['A-101', 'Floor plans 1'], ['A-102', 'Floor plans 2'], ['A-103', 'Floor plans 3'], ['A-201', 'Elevations, south and north'], ['A-202', 'Elevations, east and west'], ['A-301', 'Sections']] as [string, string][];
// One plan per A1 sheet (#1127): five storeys, five plan sheets.
const SHEETS_5 = [['A-101', 'Floor plans 1'], ['A-102', 'Floor plans 2'], ['A-103', 'Floor plans 3'], ['A-104', 'Floor plans 4'], ['A-105', 'Floor plans 5'], ['A-201', 'Elevations, south and north'], ['A-202', 'Elevations, east and west'], ['A-301', 'Sections']] as [string, string][];
const SHEETS_2 = [['A-101', 'Floor plans 1'], ['A-102', 'Floor plans 2'], ['A-201', 'Elevations, south and north'], ['A-202', 'Elevations, east and west'], ['A-301', 'Sections']] as [string, string][];
/**
 * `sheets` and the foundation plan in the starting set of a model with footings or piles: one sheet of its own, numbered
 * `number`, after the last plans sheet; every other sheet keeps its number and name.
 */
const withFoundationSheet = (sheets: [string, string][], number: string, level: string): [string, string][] => {
  const after = sheets.filter(([n]) => n.startsWith('A-1')).length;
  return [...sheets.slice(0, after), [number, `Foundation Plan - ${level}`], ...sheets.slice(after)];
};
const WIDENED: Record<string, Case> = {
  duplex: {
    name: 'duplex (Revit 2011, two-family house)', file: models('ara3d/duplex.ifc'),
    // East and west were a sheet each until a pair could be stacked (row-fit.ts). Its seven footings give the starting set a foundation plan on T/FDN.
    storeys: ['Level 1', 'Level 2', 'T/FDN', 'Roof'], doors: 14, windows: 24, rooms: 21, sheets: withFoundationSheet(SHEETS_2, 'A-103', 'T/FDN'), foundationPlan: 'T/FDN',
    emptyPlans: ['Roof'], sections: 2, elevationDoorSymbols: 0, sectionCuts: ['IfcSlab', 'IfcWallStandardCase'], notDrawn: [],
  },
  'C20-Institute-Var-2': {
    name: 'C20-Institute-Var-2 (ArchiCAD 20, office with terrain site)', file: models('ara3d/C20-Institute-Var-2.ifc'),
    storeys: ['Keller', 'Erdgeschoss', '1. Obergeschoss', '2. Obergeschoss', 'Dachgeschoss'], doors: 77, windows: 206, rooms: 82, sheets: SHEETS_3,
    emptyPlans: [], sections: 2, elevationDoorSymbols: 0, sectionCuts: ['IfcSlab', 'IfcWallStandardCase'], notDrawn: [],
  },
  '01_BIMcollab_Example_ARC': {
    name: '01_BIMcollab_Example_ARC (Bonsai, five storeys, terrain site)', file: models('various/01_BIMcollab_Example_ARC.ifc'),
    storeys: ['-01 Foundation', '00 Ground floor', '01 First floor', '02 Second floor', '03 Roof'], doors: 57, windows: 115, rooms: 51, sheets: withFoundationSheet(SHEETS_5, 'A-106', '-01 Foundation'), foundationPlan: '-01 Foundation',
    emptyPlans: [], sections: 2, elevationDoorSymbols: 0, sectionCuts: ['IfcSlab', 'IfcWall'], // 'Skylight' is a window with no representation that aggregates 45 window parts (a curtain wall panel set): the parts are drawn, it has no geometry of its own.
    notDrawn: ['112KHbjkLLJf$JsfJJCoBc'],
  },
  rvt01: {
    name: 'rvt01 (Revit 2024, six storeys)', file: models('various/rvt01.ifc'),
    storeys: ['B1_UNDER GROUND TANK', 'RD_ROAD LEVEL', 'GA_GATE LEVEL', 'GR_GROUND FLOOR FFL', 'F1_FLOOR 1 FFL', 'RF_ROOF FFL'], doors: 37, windows: 12, rooms: 53, sheets: SHEETS_3,
    emptyPlans: ['B1_UNDER GROUND TANK'], mergedLevels: ['RD_ROAD LEVEL'], sections: 2, elevationDoorSymbols: 0, sectionCuts: ['IfcWall', 'IfcCovering'], notDrawn: [],
  },
  schependomlaan: {
    name: 'schependomlaan (ArchiCAD 18, 49 MB, apartment block with terrain)', file: models('ara3d/schependomlaan.ifc'),
    storeys: ['-1 fundering', '00 begane grond', '01 eerste verdieping', '02 tweede verdieping', '03 derde verdieping', '04 dak'], doors: 205, windows: 259, rooms: 100, sheets: SHEETS_3,
    emptyPlans: ['04 dak'], sections: 2, elevationDoorSymbols: 0, sectionCuts: ['IfcSlab', 'IfcWall'], doorsWithoutSymbol: 45, doorPieces: 52, doorsWithoutSymbolByName: { stelkozijn: 65, liftdeur: 32 }, notDrawn: [],
    // Of the 205 doors, 97 have no symbol of their own, all of them 'stelkozijn' (65) or 'liftdeur' (32). 52 of them are sub-frames and linings that stand in the gap of a door the wall hosts: since #890 and #900 one gap draws one door symbol, so they are pieces of it, not doors. The 45 doors are "stelkozijn" and "liftdeur" whose only geometry is a box 3 cm to 32 cm high (a sill or a head, 6 faces) that no plan cut reaches, with no host wall: the model's own.
  },
  ISSUE_034_HouseZ: {
    name: 'ISSUE_034 HouseZ (Rhino ASIFC export)', file: models('ara3d/ISSUE_034_HouseZ.ifc'),
    storeys: ['Roof', 'Ground Floor', 'First Floor'], doors: 15, windows: 22, rooms: 5, sheets: SHEETS_2,
    emptyPlans: [], sections: 2, elevationDoorSymbols: 0, sectionCuts: ['IfcSlab', 'IfcWall'],
    // Five doors and windows are contained in the IfcSite, not in a storey (the exporter's). Since #825 they stand on the building's footprint and are drawn with it, so none is left out.
    notDrawn: [],
  },
};

const CASES: Case[] = [
  {
    name: 'AC20-FZK-Haus (ArchiCAD 20, KIT)', file: here('../../../../apps/viewer/src/test/__fixtures__/AC20-FZK-Haus.ifc'),
    storeys: ['Erdgeschoss', 'Dachgeschoss'], doors: 5, windows: 11, rooms: 7,
    sheets: [['A-101', 'Floor plans'], ['A-201', 'Elevations, south and north'], ['A-202', 'Elevations, east and west'], ['A-301', 'Sections']],
    emptyPlans: [], sections: 2,
    // Two outside doors: the sliding terrace door (south) draws; the entrance (west) states no operation, so it draws nothing.
    elevationDoorSymbols: 1, sectionCuts: ['IfcSlab', 'IfcWallStandardCase'], notDrawn: [],
  },
  {
    name: 'bloc-p4 (residential block, five storeys)', file: here('../../../../apps/viewer/public/samples/bloc-p4.ifc'),
    storeys: ['Parter', 'Etaj 1', 'Etaj 2', 'Etaj 3', 'Etaj 4'], doors: 86, windows: 89, rooms: 90,
    sheets: SHEETS_3,
    emptyPlans: [], sections: 2, elevationDoorSymbols: 0, sectionCuts: ['IfcSlab', 'IfcWall'], notDrawn: [],
  },
  {
    name: 'federated arch.ifc (hand-written, two levels)', file: here('../../../../apps/viewer/src/test/fixtures/federated/arch.ifc'),
    storeys: ['Level 0', 'Level 1'], doors: 1, windows: 0, rooms: 0,
    sheets: [['A-101', 'Floor plans'], ['A-201', 'Elevations, south and north'], ['A-202', 'Elevations, east and west'], ['A-301', 'Sections']],
    emptyPlans: [], sections: 2,
    // The file has no IfcOpeningElement: its one door sits inside a solid wall, which hides it from both sides.
    elevationDoorSymbols: 0, sectionCuts: ['IfcWall'], notDrawn: [],
  },
  {
    // A second large model (6 sheets), a Norwegian school: 56 MB, no redistribution licence stated, so it is never committed.
    // Get it with `pnpm fixtures` (the path is below) or point IFCSHEET_ACCEPTANCE_SKOLEBYGG at a copy.
    name: 'ISSUE_068 skolebygg (school, optional)', file: process.env.IFCSHEET_ACCEPTANCE_SKOLEBYGG ?? here('../../../../tests/models/ara3d/ISSUE_068_ARK_NUS_skolebygg.ifc'),
    storeys: ['Plan 00U', 'Plan 01', 'Plan 02', 'Plan 03', 'Plan 04'], doors: 310, windows: 266, rooms: 307,
    sheets: [['A-101', 'Floor plans 1'], ['A-102', 'Floor plans 2'], ['A-103', 'Floor plans 3'], ['A-201', 'Elevations, south and north'], ['A-202', 'Elevations, east and west'], ['A-301', 'Sections']],
    // Plan 04 cuts nothing (roof storey). The 8 curtain wall doors, parts of an IfcCurtainWall, are drawn since #586, and the 9 doors and
    // windows that lie wholly above or below their storey plan's cut (seven wall hatches, two windows whose sill is 1 cm over Plan 01's 1.2 m cut)
    // are drawn through the host-wall rule: a plan shows the symbol of a door or window whose host wall it cuts (#586, `opening-hosts.ts`).
    // Take an id out when its element is drawn; never add one.
    emptyPlans: ['Plan 04'], sections: 2, elevationDoorSymbols: 0, sectionCuts: ['IfcSlab', 'IfcWallStandardCase'],
    notDrawn: [],
  },
  // The models below widen the set (#557): other authoring tools, a terrain site, a large file. Each is read from `tests/models` (`pnpm fixtures`)
  // and skipped when absent. Their counts are the files' own. Elevation door symbols are asserted as at least 0: none maps its window types, and some of these were measured at 0.
  ...(['duplex', 'C20-Institute-Var-2', '01_BIMcollab_Example_ARC', 'rvt01', 'schependomlaan', 'ISSUE_034_HouseZ'] as const).map((key): Case => WIDENED[key]),
];

const missingWasm = !existsSync(WASM) && !process.env.CI;
if (missingWasm) console.warn('[ifcsheet] skipping the acceptance set: wasm bundle not built (`pnpm build:wasm:fetch`)');

const dirs: string[] = [];
afterAll(() => { for (const dir of dirs) rmSync(dir, { recursive: true, force: true }); });
const scratch = (): string => { const dir = mkdtempSync(join(tmpdir(), 'ifcsheet-acceptance-')); dirs.push(dir); return dir; };

async function pageTexts(pdf: string): Promise<string[][]> {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const require = createRequire(import.meta.url);
  const task = pdfjs.getDocument({ data: new Uint8Array(readFileSync(pdf)), standardFontDataUrl: `${join(dirname(require.resolve('pdfjs-dist/package.json')), 'standard_fonts')}/` });
  const doc = await task.promise;
  try {
    const pages: string[][] = [];
    for (let n = 1; n <= doc.numPages; n++) pages.push((await (await doc.getPage(n)).getTextContent()).items.map((i) => ('str' in i ? i.str : '')).filter((t) => t.trim() !== ''));
    return pages;
  } finally {
    await task.destroy();
  }
}

/** The ids of the elements of `ifcType` a drawing shows (cut or seen). */
function shown(drawing: Drawing2D, ifcType: string): Set<number> {
  return new Set([...drawing.cutPolygons, ...drawing.lines].filter((e) => e.ifcType === ifcType).map((e) => e.entityId));
}
const cutOf = (drawing: Drawing2D, ifcType: string): number => drawing.cutPolygons.filter((p) => p.ifcType === ifcType).length;

/** The GlobalIds of the model's elements of `type` (upper case, as the parser indexes them) that no plan shows, sorted. */
function notDrawnOf(r: Run, c: Case, ifcType: string, type: string): string[] {
  // Drawn by its cut or lines, or by its symbol: a plan draws the symbol of a door or window whose host wall it cuts, though the opening lies above or below the cut (#586).
  const drawn = new Set(r.plans.flatMap((p) => [...shown(p.drawing, ifcType)]));
  const kind = ifcType === 'IfcDoor' ? 'door' : 'window';
  for (const view of planViewsOf(r)) {
    for (const s of planSymbolsOf(r, view)) if (s.kind === kind) drawn.add(s.id);
  }
  const ids = r.model.dataStore.entityIndex.byType.get(type) ?? [];
  expect(ids).toHaveLength(type === 'IFCDOOR' ? c.doors : c.windows);
  for (const listed of c.notDrawn) expect(typeOf(r, listed), `${listed} is a door or window of the model`).toBeDefined();
  return ids.filter((id) => !drawn.has(id)).map((id) => r.model.dataStore.entities.getGlobalId(id) ?? `#${id}`).sort();
}
/** The storey plans of the project: only plans carry a level, and a discipline plan (the foundation plan) is not a storey's plan. */
const planViewsOf = (r: Run): PlanProjectView[] => r.set.document.views.filter((v): v is PlanProjectView => v.kind === 'plan' && !v.discipline);
/**
 * The segments a set's sheets draw more than once (FZK's DXF held 787 extra copies before `line-overlap.ts`): two segments of a
 * sheet whose ends meet within 0.005 mm on paper. A speck under 0.05 mm (a curve's facet, its direction all float noise) is left
 * out. `lines` counts the copies among the CUT, SEEN and HIDDEN pens; `symbols`, those where one is a door's or window's symbol
 * (`shapesOffLines`): a leaf on the wall's cut line, two symbols on one line; `frames`, those where one is a side of a symbol's closed
 * frame, which is kept whole (one object on its layer in a DXF).
 */
function stackedStrokes(sheets: Awaited<ReturnType<typeof sheetGraphics>>): { lines: number; symbols: number; frames: number } {
  let lines = 0, symbols = 0, frames = 0;
  const q = (v: number) => Math.round(v / 0.005);
  for (const sheet of sheets) {
    const at = new Map<string, string>();
    for (const pen of sheet.pens) {
      if (!['CUT', 'SEEN', 'HIDDEN', 'SYMBOLS'].includes(pen.layer)) continue;
      for (const run of pen.runs) for (let i = 1, frame = pen.layer === 'SYMBOLS' && run.length >= 4 && run[0].x === run[run.length - 1].x && run[0].y === run[run.length - 1].y; i < run.length; i++) {
        const a = run[i - 1], b = run[i];
        if (Math.hypot(b.x - a.x, b.y - a.y) < 0.05) continue;
        const [p, o] = [[q(a.x), q(a.y)], [q(b.x), q(b.y)]].sort((u, v) => u[0] - v[0] || u[1] - v[1]);
        const key = `${p}|${o}`;
        const before = at.get(key);
        const mine = frame ? 'FRAME' : pen.layer;
        if (before === undefined) { at.set(key, mine); continue; }
        if (before === 'FRAME' || mine === 'FRAME') frames++; else if (before === 'SYMBOLS' || mine === 'SYMBOLS') symbols++; else lines++;
      }
    }
  }
  return { lines, symbols, frames };
}

function planSymbolsOf(r: Run, view: PlanProjectView) {
  const drawing = r.plans.find((p) => p.name === view.name)!.drawing;
  const project = { joineryTypes: [], joineryMapping: DEFAULT_JOINERY_MAPPING };
  return planOpeningSymbols(r.model.buildingMeshes, drawing.config.plane, { live: { dataStore: r.model.dataStore, view: null }, project }, resolveViewGraphics(view, r.set.document.viewTemplates), view.level);
}
const typeOf = (r: Run, globalId: string): string | undefined => {
  const ds = r.model.dataStore;
  for (const type of ['IFCDOOR', 'IFCWINDOW']) if ((ds.entityIndex.byType.get(type) ?? []).some((id) => ds.entities.getGlobalId(id) === globalId)) return type;
  return undefined;
};

interface Run {
  model: OpenedModel;
  set: DefaultSet;
  plans: { name: string; drawing: Drawing2D }[];
  sections: { name: string; drawing: Drawing2D }[];
  elevations: { name: string; drawing: Drawing2D }[];
  pdf: string;
  dxfDir: string;
  stderr: string;
  code: number;
}

/** Opens the model, cuts its starting set's views, then prints that set with the register as a project through the command line. */
async function runCase(c: Case): Promise<Run> {
  const model = await openModel(new Uint8Array(readFileSync(c.file)));
  const set = generateDefaultSet(model, { now: Date.UTC(2026, 9, 30) });
  if (!set || !model.extent) throw new Error(`${c.name}: no set: the model has no extent`);
  const drawings = await generateViewDrawings(set.document.views, model.buildingMeshes, set.levels, model.extent, (view, error) => { throw new Error(`${c.name}: ${view.name} did not draw: ${String(error)}`); });
  // The storey checks read the storey plans: a discipline plan (the foundation plan of a model with footings) draws by its own rules.
  const of = (kind: string) => set.document.views.filter((v) => v.kind === kind && !(v.kind === 'plan' && v.discipline)).map((v) => ({ name: v.name, drawing: drawings.get(v.id)! }));
  // The saved project: the set's own views and sheets, and a sheet for the drawing register.
  const doc = set.document;
  const register = { id: 'sheet-register', number: 'R-001', name: 'Drawing register', createdAt: 0, paper: 'A3', orientation: 'landscape', viewports: [{ id: 'vp-register', viewId: 'register', x: 200, y: 140, scale: 50, width: 0, height: 0, center: null }] };
  const project = join(scratch(), 'acceptance.ifclite-project.json');
  writeFileSync(project, JSON.stringify({
    format: PROJECT_FILE_FORMAT, version: PROJECT_FILE_VERSION, name: c.name,
    views: doc.views, viewTemplates: doc.viewTemplates, titleBlock: doc.titleBlock,
    sheets: [register, ...doc.sheets], schedules: [{ id: 'register', name: 'Drawing register', kind: 'register', createdAt: 0 }],
  }));
  const out = scratch();
  const err: string[] = [];
  const code = await run(['build', c.file, '--project', project, '--out', join(out, 'set.pdf'), '--dxf', join(out, 'dxf')], { stdout: () => {}, stderr: (t) => void err.push(t) });
  return { model, set, plans: of('plan'), sections: of('section'), elevations: of('elevation'), pdf: join(out, 'set.pdf'), dxfDir: join(out, 'dxf'), stderr: err.join(''), code };
}

describe.skipIf(missingWasm)('Milestone 1 acceptance set (#557)', () => {
  for (const c of CASES) {
    const absent = existsSync(c.file) ? null : `${c.file} not found: run \`pnpm fixtures\``;
    if (absent) console.warn(`[ifcsheet] skipping the acceptance model ${c.name}: ${absent}`);
    describe.skipIf(absent !== null)(c.name, () => {
      let r: Run;
      beforeAll(async () => { r = await runCase(c); }, 600_000);

      it('is the model the checks below were written for', () => {
        const byType = r.model.dataStore.entityIndex.byType;
        expect(r.model.storeys.map((s) => s.name).sort()).toEqual([...c.storeys].sort());
        expect(byType.get('IFCDOOR')?.length ?? 0).toBe(c.doors);
        expect(byType.get('IFCWINDOW')?.length ?? 0).toBe(c.windows);
      });

      it('has a foundation plan in the starting set on the lowest level exactly when the model has footings or piles', () => {
        const foundation = r.set.document.views.filter((v): v is PlanProjectView => v.kind === 'plan' && v.discipline === 'foundation');
        expect(foundation.map((v) => v.level.name)).toEqual(c.foundationPlan ? [c.foundationPlan] : []);
        expect(r.model.footingsOrPiles === true).toBe(c.foundationPlan !== undefined);
      });

      it('has a plan for each storey, with cut walls on every plan that passes through the building', () => {
        expect(r.plans.map((p) => p.name).sort()).toEqual(c.storeys.filter((n) => !(c.mergedLevels ?? []).includes(n)).sort());
        const walls = (p: Run['plans'][number]) => cutOf(p.drawing, 'IfcWall') + cutOf(p.drawing, 'IfcWallStandardCase');
        for (const plan of r.plans.filter((p) => !c.emptyPlans.includes(p.name))) expect(walls(plan), `${plan.name}: cut walls`).toBeGreaterThan(0);
        for (const plan of r.plans.filter((p) => c.emptyPlans.includes(p.name))) expect(walls(plan), `${plan.name}: cut walls`).toBe(0);
      });

      it.skipIf(c.doors === 0)('cuts the doors and draws them on the plans', () => {
        expect(r.plans.reduce((n, p) => n + cutOf(p.drawing, 'IfcDoor'), 0)).toBeGreaterThan(0);
        expect(notDrawnOf(r, c, 'IfcDoor', 'IFCDOOR')).toEqual(c.notDrawn.filter((id) => typeOf(r, id) === 'IFCDOOR').sort());
      });

      it.skipIf(c.doors === 0)('draws a symbol for the doors a plan cuts: they are the doors drawn, none is left out and none is invented (#587)', () => {
        const symbolIds = new Set<number>();
        let cutDoors = 0, cutAndSymbolled = 0;
        const cutWithoutSymbol = new Set<number>();
        for (const view of planViewsOf(r)) {
          const drawing = r.plans.find((p) => p.name === view.name)!.drawing;
          const doors = planSymbolsOf(r, view).filter((s) => s.kind === 'door');
          const seen = shown(drawing, 'IfcDoor');
          const hosts = openingHostsOf(r.model.dataStore);
          // A symbol is the symbol of a door the plan draws, or of one hosted in a wall the plan cuts (#586), and every door its cut passes through has one.
          for (const s of doors) { expect(seen.has(s.id) || hosts.has(s.id), `${view.name}: door ${s.id} has a symbol but the plan does not draw it`).toBe(true); symbolIds.add(s.id); }
          const have = new Set(doors.map((s) => s.id));
          const cut = new Set(drawing.cutPolygons.filter((p) => p.ifcType === 'IfcDoor').map((p) => p.entityId));
          cutDoors += cut.size;
          cutAndSymbolled += [...cut].filter((id) => have.has(id)).length;
          for (const id of cut) if (!have.has(id)) cutWithoutSymbol.add(id);
          // A door symbol is its swing and leaf: shapes, not an empty mark.
          for (const s of doors) expect(s.shapes.length + (s.heavy?.length ?? 0), `${view.name}: door ${s.id} symbol`).toBeGreaterThan(0);
        }
        expect(symbolIds.size, 'door symbols').toBeGreaterThan(0);
        expect(symbolIds.size, 'every door the plans draw has a symbol').toBeGreaterThanOrEqual(c.doors - (c.doorsWithoutSymbol ?? 0) - (c.doorPieces ?? 0) - c.notDrawn.filter((id) => typeOf(r, id) === 'IFCDOOR').length);
        if (c.doorsWithoutSymbolByName) {
          // Measured on the model: the 32 'liftdeur' are 4 head boxes and 28 pieces of 4 lift doors, each of which the group rule keeps drawn (7 pieces each, #900); the 65 'stelkozijn' are 41 boxes and 24 sub-frames in hosted doors' gaps (#890).
          const ds = r.model.dataStore;
          const missing: Record<string, number> = {};
          for (const id of ds.entityIndex.byType.get('IFCDOOR') ?? []) if (!symbolIds.has(id)) { const n = String(ds.entities.getName(id) ?? '').replace(/[:\d].*$/, '').trim(); missing[n] = (missing[n] ?? 0) + 1; }
          for (const [n, count] of Object.entries(missing)) expect(count, `doors named "${n}" without a symbol`).toBeLessThanOrEqual(c.doorsWithoutSymbolByName[n] ?? 0);
        }
        expect(cutDoors).toBeGreaterThan(0);
        // The piece of a door (a sub-frame in its gap) stays in the plan as the cut it is and has no symbol of its own (#890, #900): no more of them than the model has.
        expect(cutWithoutSymbol.size, 'the doors a plan cuts that have no symbol: pieces of another door').toBeLessThanOrEqual(c.doorPieces ?? 0);
      });

      it.skipIf(c.doors + c.windows === 0)('prints the symbols on the sheets in place of the doors\' and windows\' cut: a SYMBOLS pen on the floor plan sheets (#587)', async () => {
        const sheets = await sheetGraphics(r.set, r.model);
        const symbolRuns = sheets.flatMap((s) => s.pens.filter((p) => p.layer === 'SYMBOLS')).reduce((n, p) => n + p.runs.length, 0);
        expect(symbolRuns, 'symbol runs on the sheets').toBeGreaterThan(0);
        expect(sheets.some((s) => s.pens.some((p) => p.layer === 'SYMBOLS' && p.runs.length > 0 && !p.dash)), 'a solid symbol pen').toBe(true);
      }, 600_000);

      it.skipIf(c.doors === 0)('draws the opening lines of the doors the elevations see, over the drawing (#587)', async () => {
        const project = { joineryTypes: [], joineryMapping: DEFAULT_JOINERY_MAPPING };
        expect(r.elevations.length, 'elevations').toBe(4);
        let doors = 0;
        let all = 0;
        for (const view of r.set.document.views.filter((v) => v.kind === 'elevation')) {
          const drawing = r.elevations.find((e) => e.name === view.name)!.drawing;
          const symbols = viewOpeningSymbols(r.model.buildingMeshes, drawing.config.plane, drawing, { live: { dataStore: r.model.dataStore, view: null }, project }, resolveViewGraphics(view, r.set.document.viewTemplates));
          const seen = visibleEntities(drawing);
          // A symbol is the symbol of a door or window the elevation shows, and is strokes, not an empty mark; an untyped window gets the plain window of its measured box (#651).
          for (const s of symbols) {
            expect(seen.has(s.id), `${view.name}: ${s.kind} ${s.id} has a symbol but the elevation does not show it`).toBe(true);
            expect(s.shapes.length + (s.dashed?.length ?? 0) + (s.heavy?.length ?? 0), `${view.name}: ${s.kind} ${s.id} symbol`).toBeGreaterThan(0);
          }
          doors += symbols.filter((s) => s.kind === 'door').length;
          all += symbols.length;
        }
        expect(doors, 'door symbols on the elevations').toBeGreaterThanOrEqual(c.elevationDoorSymbols);
        // The sheets carry them: the elevation sheets (A-2xx) have a SYMBOLS pen exactly when the elevations have symbols.
        const sheets = await sheetGraphics(r.set, r.model);
        const onElevations = sheets.filter((sh) => /^A-20/.test(sh.number)).reduce((n, sh) => n + sh.pens.filter((p) => p.layer === 'SYMBOLS').reduce((m, p) => m + p.runs.length, 0), 0);
        expect(onElevations > 0, 'symbol runs on the elevation sheets').toBe(all > 0);
      }, 600_000);

      it.skipIf(c.windows === 0)('cuts the windows and draws them on the plans', () => {
        expect(r.plans.reduce((n, p) => n + cutOf(p.drawing, 'IfcWindow'), 0)).toBeGreaterThan(0);
        expect(notDrawnOf(r, c, 'IfcWindow', 'IFCWINDOW')).toEqual(c.notDrawn.filter((id) => typeOf(r, id) === 'IFCWINDOW').sort());
      });

      it('draws no segment twice: a seen or hidden line on a cut line, two copies of one line, or a symbol on a wall line, is one stroke (stacked strokes)', async () => {
        const { lines, symbols, frames } = stackedStrokes(await sheetGraphics(r.set, r.model));
        if (frames) console.warn(`[ifcsheet] ${c.name}: ${frames} segments of a closed door or window frame lie on a line of the drawing (kept whole, one object on its layer)`);
        expect(lines, 'segments drawn more than once on the CUT, SEEN and HIDDEN layers').toBe(0);
        expect(symbols, 'door and window symbol segments drawn on a line of the drawing or on another symbol').toBe(0);
      }, 600_000);

      it('has sections with cut faces, through the classes that must be cut', () => {
        expect(r.sections).toHaveLength(c.sections);
        for (const section of r.sections) expect(section.drawing.cutPolygons.length, `${section.name}: cut faces`).toBeGreaterThan(0);
        for (const ifcType of c.sectionCuts) expect(r.sections.reduce((n, s) => n + cutOf(s.drawing, ifcType), 0), `${ifcType} cut by a section`).toBeGreaterThan(0);
      });

      it.skipIf(c.rooms === 0)('has the model\'s rooms in the room schedule', () => {
        const read = readRooms(r.model.dataStore, r.model.meshes);
        expect(roomSchedule(read.levels, read.rooms).rooms).toBe(c.rooms);
      });

      it('lists the set\'s sheets, in set order, in the drawing register', () => {
        expect(r.set.document.sheets.map((s) => [s.number, s.name])).toEqual(c.sheets);
        const rows = drawingRegisterRows({ sheets: r.set.document.sheets });
        expect(rows.map((row) => [row.number, row.title])).toEqual(c.sheets);
      });

      it('prints the set with `build --project`: a PDF page and a DXF per sheet, the register page naming every sheet', async () => {
        expect(r.stderr).toContain(`printing the drawing set of`);
        expect(r.stderr).toContain(`${c.sheets.length + 1} sheets`);
        expect(r.code, r.stderr.slice(0, 500)).toBe(EXIT.ok);
        const pages = await pageTexts(r.pdf);
        expect(pages).toHaveLength(c.sheets.length + 1);
        expect(pages[0]).toEqual(expect.arrayContaining(['Drawing register', ...c.sheets.map(([number]) => number), ...c.sheets.map(([, name]) => name)]));
        const files = readdirSync(r.dxfDir).sort();
        expect(files).toEqual(['R-001.dxf', ...c.sheets.map(([number]) => `${number}.dxf`)].sort());
        for (const file of files) expect(new DxfParser().parseSync(readFileSync(join(r.dxfDir, file), 'utf8'))?.entities.length, file).toBeGreaterThan(0);
      });
    });
  }
});
