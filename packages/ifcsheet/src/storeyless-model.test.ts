/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * A model whose storeys hold nothing drawn, or that has no storey, is framed on its main body and gets the set the app gives it
 * (`apps/viewer/src/project/engine-storeyless-set.test.ts` holds the two together): one plan cut at mid-height when there is no
 * storey. The engine framed only what storeys contain, so such a model had no extent and `ifcsheet build` refused it as having "no
 * geometry": 60 of the 129 models one night run tried, from files of one element to a site of ten buildings with no storeys.
 */

import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';
import { EXIT, run } from './cli.js';
import { drawingSetFromIfc } from './drawing-set-from-ifc.js';
import { generateDefaultSet } from './index.js';
import { openModel } from './headless.js';
import { joinModels } from './joined-models.js';
import { generateViewDrawings } from './view-drawings.js';

const WALLS = fileURLToPath(new URL('./__fixtures__/walls-no-storey.ifc', import.meta.url));
const WASM = fileURLToPath(new URL('../../wasm/pkg/ifc-lite_bg.wasm', import.meta.url));
const missing = !existsSync(WASM) ? 'wasm bundle not built: run `pnpm build:wasm:fetch` (or `bash scripts/build-wasm.sh`)' : null;
if (missing) console.warn(`[ifcsheet] skipping the storey-less model tests: ${missing}`);

const text = readFileSync(WALLS, 'utf8');
const CONTAINED = /^#96=IFCRELCONTAINEDINSPATIALSTRUCTURE.*\n/m;
const added = (ifc: string, lines: string) => ifc.replace(/ENDSEC;\nEND-ISO/, `${lines}ENDSEC;\nEND-ISO`);
/** The same two walls contained nowhere: no spatial structure holds them. */
const loose = text.replace(CONTAINED, '');
/** The two walls and a small one like them 500 m east, in the building too. */
const farWall = added(text, `#100=IFCCARTESIANPOINT((500.,0.,0.));
#101=IFCAXIS2PLACEMENT3D(#100,#11,#12);
#102=IFCLOCALPLACEMENT(#23,#101);
#103=IFCRECTANGLEPROFILEDEF(.AREA.,'C',#42,1.,0.3);
#104=IFCEXTRUDEDAREASOLID(#103,#13,#11,1.);
#105=IFCSHAPEREPRESENTATION(#15,'Body','SweptSolid',(#104));
#106=IFCPRODUCTDEFINITIONSHAPE($,$,(#105));
#107=IFCWALL('3wallsNoStoreyWallC001',$,'Survey marker',$,$,#102,#106,$,.STANDARD.);
#108=IFCRELCONTAINEDINSPATIALSTRUCTURE('3wallsNoStoreyContain2',$,$,$,(#107),#31);
`);
const STOREY = `#32=IFCBUILDINGSTOREY('3wallsNoStoreyStorey01',$,'Ground floor',$,$,#23,$,$,.ELEMENT.,0.);
#36=IFCRELAGGREGATES('3wallsNoStoreyAggBldg1',$,$,$,#31,(#32));
`;
/** The two walls in the building, beside a storey that holds nothing. */
const emptyStorey = added(text, STOREY);
/** The two walls on a storey, the one 500 m east in the building, outside it. */
const heldStorey = added(farWall.replace(/\(#48,#57\),#31\)/, '(#48,#57),#32)'), STOREY);
/** Wall A with a window opening cut out of it: its mesh carries no local box, the opening's does. */
const cutWall = added(text, `#110=IFCCARTESIANPOINT((3.,0.15));
#111=IFCAXIS2PLACEMENT2D(#110,#40);
#112=IFCRECTANGLEPROFILEDEF(.AREA.,'O',#111,1.,0.6);
#113=IFCCARTESIANPOINT((0.,0.,1.));
#114=IFCAXIS2PLACEMENT3D(#113,#11,#12);
#115=IFCEXTRUDEDAREASOLID(#112,#114,#11,1.);
#116=IFCSHAPEREPRESENTATION(#15,'Body','SweptSolid',(#115));
#117=IFCPRODUCTDEFINITIONSHAPE($,$,(#116));
#118=IFCLOCALPLACEMENT(#47,#13);
#119=IFCOPENINGELEMENT('3wallsNoStoreyOpening1',$,'Opening',$,$,#118,#117,$,.OPENING.);
#120=IFCRELVOIDSELEMENT('3wallsNoStoreyVoids001',$,$,$,#48,#119);
`);
/** The two walls 60 mm high, as a tray or a plate stands. */
const low = text.replace(/,#11,3\.\)/g, ',#11,0.06)');
/** A storey and no element at all. */
const storeyAlone = added(loose.replace(/^#(48|57)=IFCWALL.*\n/gm, ''), STOREY);

const bytes = (ifc: string) => new TextEncoder().encode(ifc);
const elementsDrawn = (model: { buildingMeshes: readonly { expressId: number }[] }) => [...new Set(model.buildingMeshes.map((m) => m.expressId))].sort((a, b) => a - b);
const plans = (set: { document: { views: readonly { kind: string; name: string }[] } }) => set.document.views.filter((v) => v.kind === 'plan').map((v) => v.name);

const dir = mkdtempSync(join(tmpdir(), 'ifcsheet-storeyless-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

describe.skipIf(missing !== null)('a model no storey of which holds anything is drawn', () => {
  it('two walls in a building with no storey frame the extent, and the set has one plan cut at mid-height', async () => {
    const model = await openModel(bytes(text));
    expect(model.storeys).toEqual([]);
    expect(model.outsideStoreys).toBe(true);
    expect(elementsDrawn(model)).toEqual([48, 57]);
    const extent = model.extent!;
    expect(extent).not.toBeNull();
    // 6 m by 4 m on plan, 3 m high (Y up).
    expect(extent.max.y - extent.min.y).toBeCloseTo(3, 3);
    expect(extent.max.x - extent.min.x).toBeCloseTo(6, 3);
    expect(extent.max.z - extent.min.z).toBeCloseTo(4, 3);
    const set = generateDefaultSet(model)!;
    expect(plans(set)).toHaveLength(1);
    expect(set.notes).toContainEqual({ key: 'draftSet.note.noStoreys', params: { height: 1.5 } });
    expect(set.document.sheets.length).toBeGreaterThan(0);
  }, 120_000);

  it('the plan cuts both walls, it is not an empty sheet', async () => {
    const model = await openModel(bytes(text));
    const set = generateDefaultSet(model)!;
    const plan = set.document.views.find((v) => v.kind === 'plan')!;
    const drawing = (await generateViewDrawings([plan], model.buildingMeshes, set.levels, model.extent!)).get(plan.id)!;
    expect([...new Set(drawing.cutPolygons.map((p) => p.entityId))].sort((x, y) => x - y)).toEqual([48, 57]);
    expect((await drawingSetFromIfc(bytes(text))).emptyViews).toEqual([]);
  }, 120_000);

  it('a wall cut by its openings is framed whole, not on its openings', async () => {
    const model = await openModel(bytes(cutWall.replace(/^#57=IFCWALL.*\n/m, '').replace('(#48,#57)', '(#48)')));
    expect(model.meshes.some((m) => m.expressId === 119)).toBe(true);
    const { min, max } = model.extent!;
    expect(max.x - min.x).toBeCloseTo(6, 3);
    expect(max.y - min.y).toBeCloseTo(3, 3);
  }, 120_000);

  it('a model 60 mm high is cut at 30 mm, where 0.1 m rounded to its bottom and the plan was blank', async () => {
    const set = await drawingSetFromIfc(bytes(low));
    expect(set.notes).toContainEqual({ key: 'draftSet.note.noStoreys', params: { height: 0.03 } });
    expect(set.emptyViews).toEqual([]);
  }, 120_000);

  it('the same walls contained nowhere are framed alike', async () => {
    const [model, contained] = [await openModel(bytes(loose)), await openModel(bytes(text))];
    const holders = (m: typeof model) => m.dataStore.entityIndex.byType.get('IFCRELCONTAINEDINSPATIALSTRUCTURE') ?? [];
    expect([[...holders(contained)], [...holders(model)]]).toEqual([[96], []]);
    expect(elementsDrawn(model)).toEqual([48, 57]);
    expect(model.extent).toEqual(contained.extent);
  }, 120_000);

  it('an element 500 m away does not stretch the frame, is named as left out, and is framed again when asked', async () => {
    const near = await openModel(bytes(text));
    const model = await openModel(bytes(farWall));
    expect(model.extent).toEqual(near.extent);
    expect(model.farElements.map((f) => f.label)).toEqual(['Survey marker']);
    expect(model.farElements[0].distance).toBeGreaterThan(480);
    const all = await openModel(bytes(farWall), { includeFarElements: true });
    expect(all.extent!.max.x - all.extent!.min.x).toBeGreaterThan(490);
    expect(all.farElements).toEqual([]);
  }, 120_000);

  it('a storey that holds some elements still frames the set alone: the ones outside it change nothing', async () => {
    const model = await openModel(bytes(heldStorey));
    expect(model.outsideStoreys).toBeUndefined();
    expect(elementsDrawn(model)).toEqual([48, 57]);
    expect(model.extent!.max.x - model.extent!.min.x).toBeCloseTo(6, 3);
    const set = generateDefaultSet(model)!;
    expect(plans(set)).toEqual(['Ground floor']);
    expect(set.notes).toEqual([]);
  }, 120_000);

  it('a storey that holds nothing keeps its plan, as in the app, over everything the model draws', async () => {
    const model = await openModel(bytes(emptyStorey));
    expect(model.outsideStoreys).toBe(true);
    expect(elementsDrawn(model)).toEqual([48, 57]);
    expect(plans(generateDefaultSet(model)!)).toEqual(['Ground floor']);
  }, 120_000);

  it('beside a model whose storeys hold the building it adds nothing to the frame, and two such models are framed together', async () => {
    const held = { model: await openModel(bytes(heldStorey)), name: 'held.ifc', idOffset: 0 };
    const outside = { model: await openModel(bytes(text)), name: 'outside.ifc', idOffset: 1000 };
    const beside = joinModels(held, [outside]).whole;
    expect(beside.outsideStoreys).toBeUndefined();
    expect(elementsDrawn(beside)).toEqual([48, 57]);
    const both = joinModels({ ...outside, idOffset: 0 }, [outside]).whole;
    expect(both.outsideStoreys).toBe(true);
    expect(elementsDrawn(both)).toEqual([48, 57, 1048, 1057]);
    expect(both.extent!.max.x - both.extent!.min.x).toBeCloseTo(6, 3);
  }, 120_000);
});

describe.skipIf(missing !== null)('ifcsheet build says what it did with such a model', () => {
  const build = async (name: string, ifc: string, ...options: string[]) => {
    const file = join(dir, `${name}.ifc`);
    writeFileSync(file, ifc);
    let err = '';
    let out = '';
    const pdf = join(dir, `${name}.pdf`);
    const code = await run(['build', file, '--out', pdf, ...options], { stdout: (t) => void (out += t), stderr: (t) => void (err += t) });
    return { code, out, err: err.replaceAll(file, `${name}.ifc`), pdf: existsSync(pdf) };
  };

  it('no storey: one plan at mid-height, exit 0', async () => {
    const r = await build('walls', text);
    expect(r.err).toBe('ifcsheet: The model has no storeys: one plan is cut at mid-height (1.5 m above its lowest point).\n');
    expect(r.code).toBe(EXIT.ok);
    expect(r.out).toMatch(/walls\.pdf: \d+ sheets? \(Walls, no storey\)/);
    expect(r.pdf).toBe(true);
  }, 120_000);

  it('in the language of the run, with the elements it left out of the frame', async () => {
    const r = await build('far', farWall, '--locale', 'ro');
    expect(r.err).toContain('Modelul nu are niveluri: se secționează un singur plan la mijlocul înălțimii (1.5 m peste cel mai de jos punct).');
    expect(r.err).toContain('lăsate deoparte la dimensionarea desenelor: 1 (Survey marker).');
    expect(r.code).toBe(EXIT.ok);
  }, 120_000);

  it('a storey that holds nothing: says so, exit 0', async () => {
    const r = await build('empty-storey', emptyStorey);
    expect(r.err).toBe("ifcsheet: No storey of the model (it has 1) holds an element with geometry: the set is measured on everything the model draws.\n");
    expect(r.code).toBe(EXIT.ok);
  }, 120_000);

  it('a storey that holds the building: says nothing new', async () => {
    const r = await build('held', heldStorey);
    expect(r.err).toBe('');
    expect(r.code).toBe(EXIT.ok);
  }, 120_000);

  it('no storey, and the end of the file missing: each said once, the damage first', async () => {
    const r = await build('cut', text.slice(0, text.lastIndexOf('ENDSEC;')));
    expect(r.err).toBe('ifcsheet: cut.ifc looks cut off, so the drawings may be incomplete; export it again.\n'
      + 'ifcsheet: The model has no storeys: one plan is cut at mid-height (1.5 m above its lowest point).\n');
    expect(r.code).toBe(EXIT.ok);
  }, 120_000);

  it('storeys and no geometry: exit 1, and that is what it says', async () => {
    const r = await build('storey-alone', storeyAlone);
    expect(r.err).toBe('ifcsheet: storey-alone.ifc has 1 storey but no geometry to lay a drawing set out on.\n');
    expect(r.code).toBe(EXIT.failed);
    expect(r.pdf).toBe(false);
  }, 120_000);

  it('neither storeys nor geometry: exit 1, in the words it had', async () => {
    const r = await build('nothing', storeyAlone.replace(/^#3[26]=.*\n/gm, ''));
    expect(r.err).toBe('ifcsheet: nothing.ifc has no geometry to lay a drawing set out on.\n');
    expect(r.code).toBe(EXIT.failed);
  }, 120_000);

  it('only a room: exit 1, not said to have no geometry', async () => {
    const room = text.replace(CONTAINED, '').replace(/^#57=IFCWALL.*\n/m, '').replace(/^#48=IFCWALL.*\n/m, "#48=IFCSPACE('3wallsNoStoreyWallA001',$,'Room',$,$,#47,#46,$,.ELEMENT.,.INTERNAL.,$);\n#97=IFCRELAGGREGATES('3wallsNoStoreyAggRoom1',$,$,$,#31,(#48));\n");
    const r = await build('room', room);
    expect(r.err).toBe('ifcsheet: room.ifc holds nothing a drawing set draws: its only geometry is of the site, terrain, rooms or openings.\n');
    expect(r.code).toBe(EXIT.failed);
  }, 120_000);
});
