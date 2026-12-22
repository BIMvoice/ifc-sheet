/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * #619: `ifcsheet build --dxf` and the app's sheet DXF for the same sheet of AC20-FZK-Haus. The CLI runs for real (`run(['build', ...])`, the
 * file it writes is read back); the app lays the default set out (`startDrawingSet`), draws A-101 (`SheetPaper` through `captureSheets`) and writes
 * it with `svgToDxf`. Both are DXF R2000, name their layers from the one CAD layer standard (`@bimvoice/ifcsheet/dxf`), and carry the same TEXT.
 * Two differences remain, both explained below: the drawing numbers in the rings before the view titles, and the marks of the two sections the
 * app's default set holds and the CLI's generated set does not. A project's own CAD rules are held by the
 * engine's `sheet-dxf.test.ts`. A wall cut hatched with its material's pattern is a HATCH of that pattern on both sides, by pen on HATCH and by
 * element on the wall's layer. By element nothing is left on a pen layer on either side.
 */

import '@/test/setup-dom.js';
import { after, afterEach, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { EXIT, run } from '@bimvoice/ifcsheet/cli';
import { commitDrafts, newDraft } from '@/drafting/draft-store';
import { addLayer } from '@/project/drafting-standards';
import { setMaterial } from '@/project/materials';
import { projectDocument } from '@/project/project-store';
import { serializeProject } from '@/project/project-file';
import { setExtent } from '@/draft-set/body';
import { clearDraftHistory } from '@/drafting/draft-store';
import { captureSheets } from '@/issue/capture';
import { publishDrawingRuntime } from '@/lib/drawing/drawing-runtime';
import { mergedSectionBounds } from '@/lib/section/section-distance';
import { startDrawingSet } from '@/project/drawing-set-actions';
import { modelLevels } from '@/project/model-levels';
import { resetProject, syncProjectWithModels, useProjectStore } from '@/project/project-store';
import { EMPTY_VIEW_DRAWING, useViewDrawings } from '@/project/view-drawings';
import { useViewerStore } from '@/store';
import { DEFAULT_DXF_EXPORT, PLAIN_LAYERS } from '@bimvoice/ifcsheet/dxf';
import { useDxfExportOptions } from './dxf-export-options';
import { FZK_HAUS, loadPlanModel, planModelMissing, type LoadedPlanModel } from '@/test/discipline-plan-fixture';

/** One entity of a DXF text: its type, layer and TEXT value, read from the group codes. */
interface Entity { type: string; layer: string; value: string }
function entitiesOf(dxf: string): { version: string; entities: Entity[] } {
  const lines = dxf.split(/\r?\n/);
  const at = lines.findIndex((l, i) => l.trim() === '$ACADVER' && lines[i - 1]?.trim() === '9');
  const entities: Entity[] = [];
  const start = lines.findIndex((l, i) => l.trim() === 'ENTITIES' && lines[i - 1]?.trim() === '2');
  for (let i = start + 1; i + 1 < lines.length; i += 2) {
    if (lines[i].trim() !== '0') continue;
    const type = lines[i + 1].trim();
    if (type === 'ENDSEC') break;
    let layer = '';
    let value = '';
    for (let j = i + 2; j + 1 < lines.length && lines[j].trim() !== '0'; j += 2) {
      if (lines[j].trim() === '8') layer = lines[j + 1];
      if (lines[j].trim() === '1') value = lines[j + 1];
    }
    entities.push({ type, layer, value });
  }
  return { version: lines[at + 2]?.trim() ?? '', entities };
}
const layersOf = (entities: readonly Entity[]) => [...new Set(entities.map((e) => e.layer))].sort();
/** The texts a file shows: each TEXT, and each ATTRIB (a mark's letter or figure, a title block field) where its INSERT stands. */
const textsOf = (entities: readonly Entity[]) => entities.filter((e) => e.type === 'TEXT' || e.type === 'ATTRIB').map((e) => e.value).sort();
/** What draws a mark on REFERENCES now: its block's INSERT with the values that follow it (DXF audit, marks), or a loose line or text. */
const MARK_ENTITIES = new Set(['LINE', 'TEXT', 'INSERT', 'ATTRIB', 'SEQEND']);

/** The material the model's walls are made of (`materials-table.fzk.test.tsx`). */
const WALL_MATERIAL = 'Leichtbeton 102890359';

const WASM = new URL('../../../../../../packages/wasm/pkg/ifc-lite_bg.wasm', import.meta.url);
const skip = planModelMissing(FZK_HAUS) || (existsSync(WASM) ? false : 'the wasm bundle is not built: run `pnpm build:wasm:fetch`');

describe('A-101 of AC20-FZK-Haus: ifcsheet build --dxf and the app write the same DXF (#619)', { skip }, () => {
  let model: LoadedPlanModel;
  const dir = skip ? '' : mkdtempSync(join(tmpdir(), 'dxf-parity-'));
  before(async () => {
    model = await loadPlanModel(FZK_HAUS);
    const geometryResult = [...useViewerStore.getState().models.values()][0].geometryResult;
    publishDrawingRuntime({ geometryResult, sourceCoordinateInfo: undefined, generateDrawing: async () => {}, isRegenerating: false });
  });
  after(() => {
    publishDrawingRuntime(null);
    if (dir) rmSync(dir, { recursive: true, force: true });
  });
  afterEach(() => {
    resetProject();
    useDxfExportOptions.setState({ ...DEFAULT_DXF_EXPORT }, true);
  });

  // happy-dom has no layout and does not map presentation attributes to computed style, which the DXF walker needs: a screen CTM (the identity: the sheet's units are
  // millimetres, only the layers and the text are compared here, not the places) and the stroke and fill an element's attributes give.
  const proto = SVGElement.prototype as unknown as { getScreenCTM?: () => DOMMatrix };
  const ownCtm = Object.getOwnPropertyDescriptor(proto, 'getScreenCTM');
  const realStyle = window.getComputedStyle.bind(window);
  before(() => {
    proto.getScreenCTM = () => new DOMMatrix();
    window.getComputedStyle = ((el: Element, pseudo?: string | null) => new Proxy(realStyle(el, pseudo), {
      get: (target, key) => (key === 'stroke' || key === 'fill' ? target[key] || el.getAttribute(key) || '' : Reflect.get(target, key) instanceof Function ? Reflect.get(target, key).bind(target) : Reflect.get(target, key)),
    })) as typeof window.getComputedStyle;
  });
  after(() => {
    window.getComputedStyle = realStyle;
    if (ownCtm) Object.defineProperty(proto, 'getScreenCTM', ownCtm); else delete proto.getScreenCTM;
  });

  /** The app's A-101, as the DXF button writes it. */
  async function appDxf(draft?: { layer: string; dimension?: true; level?: true; curved?: true }, hatch?: string): Promise<string> {
    resetProject();
    clearDraftHistory();
    useViewDrawings.setState({ byView: {} });
    syncProjectWithModels([{ key: 'm', name: 'm' }], modelLevels('m'));
    const meshes = [...useViewerStore.getState().models.values()].flatMap((m) => m.geometryResult?.meshes ?? []);
    const { models, geometryResult } = useViewerStore.getState();
    const extent = setExtent(useProjectStore.getState().levels, meshes, mergedSectionBounds(models, geometryResult)).extent;
    assert.ok(startDrawingSet(meshes, extent), 'the Wall lays out a set');
    for (const view of useProjectStore.getState().views) {
      if (view.kind === '3d') continue;
      // A view holds its drawing as generated (`ViewDrawingHost`); the sheet styles it and joins its like cut faces (`useSheetContent`). The fixture's
      // default hands it styled and joined already, which only reads the same while no material hatches the cut: a material's hatch is made per cut
      // face before the join, so with one the sheet gets what the app gives it, the drawing before styling (`references`).
      const drawing = await model.planOf(view, hatch ? { references: true } : undefined);
      useViewDrawings.setState((s) => ({ byView: { ...s.byView, [view.id]: { ...EMPTY_VIEW_DRAWING, drawing, status: 'ready' } } }));
    }
    const sheet = useProjectStore.getState().sheets.find((s) => s.number === 'A-101');
    assert.ok(sheet, `the set has an A-101 (${useProjectStore.getState().sheets.map((s) => s.number).join(', ')})`);
    if (draft) {
      // A line drafted by hand on a layer of its own, on the plan this sheet prints.
      const vp = sheet.viewports?.find((v) => useProjectStore.getState().views.find((w) => w.id === v.viewId)?.kind === 'plan');
      assert.ok(vp?.center, 'A-101 prints a plan that keeps its centre');
      const layerId = addLayer(draft.layer);
      commitDrafts([...useProjectStore.getState().drafts, newDraft(vp.viewId, layerId, { type: 'line', a: { x: vp.center.x - 3, y: vp.center.y }, b: { x: vp.center.x + 3, y: vp.center.y } }), newDraft(vp.viewId, layerId, { type: 'text', p: { x: vp.center.x - 3, y: vp.center.y + 1 }, text: 'Hand note', height: 0.25, rotation: 0 }),
        // A 2.40 m dimension, 1 m off what it measures, well inside the plan's box.
        ...(draft.dimension ? [newDraft(vp.viewId, layerId, { type: 'dimension', variant: 'aligned', a: { x: vp.center.x - 1.2, y: vp.center.y - 2 }, b: { x: vp.center.x + 1.2, y: vp.center.y - 2 }, at: { x: vp.center.x, y: vp.center.y - 1 }, height: 0.25 })] : []),
        ...(draft.level ? [newDraft(vp.viewId, layerId, { type: 'level', p: { x: vp.center.x + 2, y: vp.center.y + 2 }, value: 2.7, height: 0.25 })] : []),
        // A 0.60 m radius, a 1.20 m diameter and a right angle, inside the plan's box.
        ...(draft.curved ? [
          newDraft(vp.viewId, layerId, { type: 'radial', c: { x: vp.center.x - 2, y: vp.center.y - 2 }, r: 0.6, at: { x: vp.center.x - 1, y: vp.center.y - 1.5 }, diameter: false, height: 0.25 }),
          newDraft(vp.viewId, layerId, { type: 'radial', c: { x: vp.center.x + 2, y: vp.center.y - 2 }, r: 0.6, at: { x: vp.center.x + 3, y: vp.center.y - 1.5 }, diameter: true, height: 0.25 }),
          newDraft(vp.viewId, layerId, { type: 'angular', c: { x: vp.center.x, y: vp.center.y + 2 }, a: { x: vp.center.x + 1.5, y: vp.center.y + 2 }, b: { x: vp.center.x, y: vp.center.y + 3.5 }, at: { x: vp.center.x + 0.8, y: vp.center.y + 2.8 }, height: 0.25 }),
        ] : [])]);
    }
    // The model's walls drawn by their material (`WALL_MATERIAL`): a row of the project's materials table gives it a hatch.
    if (hatch) setMaterial(WALL_MATERIAL, { hatch, hatchScale: 1 });
    const captured = await captureSheets([sheet], { dxf: true });
    assert.deepEqual(captured.failed, []);
    return Buffer.from(captured.dxfs.get(sheet.id) ?? []).toString('latin1');
  }

  /** `ifcsheet build FZK --dxf`: the file the CLI wrote for A-101. */
  async function cliDxf(project = false, more: readonly string[] = []): Promise<string> {
    const out = mkdtempSync(join(dir, 'run-'));
    const err: string[] = [];
    // The project the app holds now, saved as the app saves it (`build --project`): its drafts, the section marks and the hand-drawn line among them.
    const saved = project ? ['--project', (writeFileSync(join(out, 'set.ifcsheet'), serializeProject(projectDocument())), join(out, 'set.ifcsheet'))] : [];
    const code = await run(['build', FZK_HAUS, ...saved, '--out', join(out, 'set.pdf'), '--dxf', join(out, 'dxf'), ...more], { stdout: () => undefined, stderr: (t) => void err.push(t) });
    assert.equal(code, EXIT.ok, err.join(''));
    return readFileSync(join(out, 'dxf', 'A-101.dxf')).toString('latin1');
  }

  it('write DXF R2000, the same layers and the same TEXT but the drawing numbers and the section marks', async () => {
    const app = entitiesOf(await appDxf());
    const cli = entitiesOf(await cliDxf());
    assert.equal(app.version, 'AC1015');
    assert.equal(cli.version, 'AC1015');
    assert.ok(cli.entities.length > 100, `the CLI file holds the drawing (${cli.entities.length} entities)`);
    // Both sides draw the plan's elevation marks ("1 / A-201", ...) and its sections' marks now (the engine's `cross-ref/`, #619), as drafts on
    // their own layer REFERENCES (`REFERENCE_LAYER`), so the layers are compared whole. Nothing is left on layer 0 (milestone 1 outcome check).
    const marks = app.entities.filter((e) => e.layer === 'REFERENCES');
    assert.ok(marks.length > 0 && marks.every((e) => MARK_ENTITIES.has(e.type)), `the reference layer holds only the reference marks (${[...new Set(marks.map((e) => e.type))].join(', ')})`);
    assert.ok(cli.entities.some((e) => e.layer === 'REFERENCES'), 'the CLI draws the reference marks on REFERENCES too');
    assert.ok(!app.entities.some((e) => e.layer === '0') && !cli.entities.some((e) => e.layer === '0'), 'nothing on layer 0');
    assert.deepEqual(layersOf(cli.entities), layersOf(app.entities));
    const drawn = app.entities;
    const appTexts = textsOf(drawn);
    const cliTexts = textsOf(cli.entities);
    assert.ok(cliTexts.length >= 18, `the CLI keeps the 18 TEXT values #624 wrote (${cliTexts.length})`);
    // The app draws each view's drawing number in a ring before its title (`TitleNumber`: "1", "2"); the engine's view title has no number yet.
    // Every other TEXT, the project name included, is the same on both sides.
    const rest = [...appTexts];
    for (const text of cliTexts) {
      const at = rest.indexOf(text);
      assert.ok(at >= 0, `the CLI writes "${text}" and the app does not`);
      rest.splice(at, 1);
    }
    // The section lines of the default set's sections (their letters and "n / A-301") are the engine's on both sides now, derived from the
    // sections' planes (`cross-ref/section-lines.ts`), so what only the app writes is the views' drawing numbers.
    assert.ok(rest.every((t) => /^\d+$/.test(t)), `what only the app writes is the views' drawing numbers (${rest.join(', ')})`);
  });

  it('write the section marks and a drafted line on the layers the app gives them, from a saved project (#619)', async () => {
    const app = entitiesOf(await appDxf({ layer: 'A-WALL-DRAFT' }));
    const cli = entitiesOf(await cliDxf(true));
    const marks = app.entities.filter((e) => e.layer === 'REFERENCES');
    assert.ok(marks.some((e) => e.type === 'INSERT') && marks.some((e) => e.type === 'ATTRIB'), 'the app draws the reference marks on REFERENCES, as blocks with their letters');
    // The same layers: the stored section symbols on REFERENCES (the layer the app lays a set's sections out on), the hand-drawn line and text on
    // the layer of their own, none on SHEET and none on 0.
    assert.deepEqual(layersOf(cli.entities), layersOf(app.entities));
    assert.ok(!layersOf(cli.entities).includes('0') && !layersOf(app.entities).includes('0'), 'nothing on layer 0');
    assert.ok(!layersOf(cli.entities).includes('SHEET'), `nothing is left on the generic SHEET layer (${layersOf(cli.entities).join(', ')})`);
    // The app writes a line as a LINE and a polyline as a polyline, the engine's writer a run as a polyline: strokes are counted together. What the app
    // also writes on REFERENCES and the engine does not is the derived reference marks ("1 / A-301", the elevation marks: `cross-ref-marks.ts`, made fresh when a
    // sheet is drawn, not stored) and some stored marks the sheet leaves out of the viewport (not looked into here).
    const strokes = (list: readonly Entity[], layer: string) => list.filter((e) => e.layer === layer && !['TEXT', 'ATTRIB', 'SEQEND'].includes(e.type)).length;
    assert.equal(strokes(cli.entities, 'A-WALL-DRAFT'), strokes(app.entities, 'A-WALL-DRAFT'), 'the drafted line');
    assert.equal(strokes(cli.entities, 'A-WALL-DRAFT'), 1);
    assert.deepEqual(textsOf(cli.entities.filter((e) => e.layer === 'A-WALL-DRAFT')), ['Hand note']);
    assert.deepEqual(textsOf(app.entities.filter((e) => e.layer === 'A-WALL-DRAFT')), ['Hand note']);
    assert.ok(strokes(cli.entities, 'REFERENCES') > 0 && strokes(cli.entities, 'REFERENCES') <= strokes(app.entities, 'REFERENCES'), 'the stored marks the sheet draws are on REFERENCES');
    assert.ok(textsOf(cli.entities.filter((e) => e.layer === 'REFERENCES')).every((t) => textsOf(marks).includes(t)), 'the marks\' labels are the app\'s');
  });

  it('write a drafted dimension as one DIMENSION entity on both sides, its block drawing the same figure (DXF audit item 5)', async () => {
    const app = await appDxf({ layer: 'A-WALL-DRAFT', dimension: true });
    const cli = await cliDxf(true);
    for (const [side, dxf] of [['app', app], ['cli', cli]] as const) {
      const dims = dimensionsOf(dxf).filter((d) => d.layer === 'A-WALL-DRAFT');
      assert.equal(dims.length, 1, `${side}: one DIMENSION on the drafted layer`);
      assert.deepEqual(dims[0].figures, ['2.40'], `${side}: its block draws the figure`);
      assert.equal(dims[0].text, '', `${side}: the figure is the measured one, through its style`);
      // No loose "2.40" stands on the layer beside it.
      assert.ok(!textsOf(entitiesOf(dxf).entities.filter((e) => e.layer === 'A-WALL-DRAFT')).includes('2.40'), `${side}: the figure is in the block only`);
    }
  });

  it('write a drafted radius, diameter and angle as DIMENSION entities on both sides, each block drawing its figure', async () => {
    const app = await appDxf({ layer: 'A-WALL-DRAFT', curved: true });
    const cli = await cliDxf(true);
    const curved = (dxf: string) => dimensionsOf(dxf).filter((d) => d.layer === 'A-WALL-DRAFT' && d.kind !== 0 && d.kind !== 1);
    const cliDims = curved(cli);
    // 4 radius, 3 diameter, 5 angular (three points), the low bits of group 70.
    assert.deepEqual(cliDims.map((d) => d.kind).sort(), [3, 4, 5], `the CLI writes one of each (${cliDims.map((d) => d.kind).join(', ')})`);
    assert.deepEqual(curved(app).map((d) => `${d.kind} ${d.text}`).sort(), cliDims.map((d) => `${d.kind} ${d.text}`).sort());
    for (const [side, dxf] of [['app', app], ['cli', cli]] as const) {
      for (const d of curved(dxf)) assert.ok(d.figures.length > 0 && d.text !== '', `${side}: the ${d.kind} block draws its figure and the DIMENSION carries it (${d.text})`);
      // Beside the DIMENSIONs the layer keeps only the hand-drawn line: no curved dimension's arc, leader or figure stands loose.
      const loose = entitiesOf(dxf).entities.filter((e) => e.layer === 'A-WALL-DRAFT' && e.type !== 'DIMENSION');
      assert.deepEqual(textsOf(loose), ['Hand note'], `${side}: the figures are in the blocks only`);
      assert.equal(loose.filter((e) => e.type !== 'TEXT').length, 1, `${side}: one loose line, the hand-drawn one (${loose.map((e) => e.type).join(', ')})`);
    }
  });

  it('write each door and window symbol as a block with one INSERT, the same on both sides (DXF audit item 7)', async () => {
    const app = await appDxf();
    const cli = await cliDxf();
    const symbols = (dxf: string) => insertsOf(dxf).filter((i) => /^(SYMBOLS|A-(DOOR|GLAZ)-SYMB)$/.test(i.layer)).map((i) => `${i.layer} ${i.block}`).sort();
    assert.ok(symbols(cli).length > 0, 'the CLI writes the symbols as INSERTs');
    assert.deepEqual(symbols(app), symbols(cli));
    for (const [side, dxf] of [['app', app], ['cli', cli]] as const) {
      const loose = entitiesOf(dxf).entities.filter((e) => /^(SYMBOLS|A-(DOOR|GLAZ)-SYMB)$/.test(e.layer) && e.type !== 'INSERT');
      assert.equal(loose.length, 0, `${side}: no symbol line is left loose`);
    }
  });

  it('write each section and elevation mark as one block, its letters and sheet references editable attributes, the same on both sides (DXF audit, marks)', async () => {
    const app = await appDxf();
    const cli = await cliDxf();
    // Sorted: the app's sheet draws the elevation marks before the sections' and CAD does not read the order; the names say which is which.
    const marks = (dxf: string) => insertsOf(dxf).filter((i) => /^(SECTION|ELEVATION)-\d+$/.test(i.block)).map((i) => `${i.layer} ${i.block}`).sort();
    assert.ok(marks(cli).some((m) => m.endsWith('SECTION-1')) && marks(cli).some((m) => m.endsWith('ELEVATION-1')), `the CLI writes the marks as INSERTs (${marks(cli).join(', ')})`);
    assert.deepEqual(marks(app), marks(cli));
    const fields = (dxf: string) => attribsOf(dxf).filter((a) => /^(SECTION|ELEVATION)-/.test(a.block)).map((a) => `${a.block} ${a.tag}=${a.value}`).sort();
    assert.ok(fields(cli).some((f) => /SECTION-\d+ SECTION=A$/.test(f)), `a section's letter is its attribute (${fields(cli).join(', ')})`);
    assert.deepEqual(fields(app), fields(cli));
  });

  it('write a drafted level mark as a block whose figure is an editable attribute, the same on both sides (DXF audit, marks)', async () => {
    const app = await appDxf({ layer: 'A-ANNO-LEVL', level: true });
    const cli = await cliDxf(true);
    const levels = (dxf: string) => insertsOf(dxf).filter((i) => i.block.startsWith('LEVEL-')).map((i) => `${i.layer} ${i.block}`);
    assert.equal(levels(cli).length, 1, 'the CLI writes the mark as one INSERT');
    assert.deepEqual(levels(app), levels(cli));
    const figures = (dxf: string) => attribsOf(dxf).filter((a) => a.block.startsWith('LEVEL-')).map((a) => `${a.tag}=${a.value}`);
    assert.deepEqual(figures(cli), ['LEVEL=+2.70']);
    assert.deepEqual(figures(app), figures(cli));
    for (const [side, dxf] of [['app', app], ['cli', cli]] as const) {
      // Beside the INSERT (with its ATTRIB and SEQEND) the layer keeps only the hand-drawn line and note, none of the mark's lines or its figure.
      const loose = entitiesOf(dxf).entities.filter((e) => e.layer === 'A-ANNO-LEVL' && !['INSERT', 'ATTRIB', 'SEQEND'].includes(e.type));
      assert.deepEqual(textsOf(loose), ['Hand note'], `${side}: the figure is in the block only`);
      assert.equal(loose.filter((e) => e.type !== 'TEXT').length, 1, `${side}: one loose line, the hand-drawn one (${loose.map((e) => e.type).join(", ")})`);
    }
  });
  it('write a wall cut by its material\'s pattern as HATCH entities of that pattern, the same on both sides, and no loose stroke (DXF audit, material patterns)', async () => {
    const app = patternHatchesOf(await appDxf(undefined, 'BRICKCUT2'));
    const cli = patternHatchesOf(await cliDxf(true));
    assert.ok(cli.hatches.length > 0, 'the CLI writes the walls\' hatch as HATCH entities');
    assert.equal(app.hatches.length, cli.hatches.length, 'one HATCH per hatched cut face as the sheet shows it, on both sides');
    // The same regions: every HATCH of the app stands where one of the CLI's does (its boundary's box, to a twentieth of a millimetre). Walls
    // joined round a corner are one region on both sides, the corner's outline, not a region per wall.
    const left = [...cli.hatches];
    for (const h of app.hatches) {
      const at = left.findIndex((c) => c.box.every((v, i) => Math.abs(v - h.box[i]) <= 0.05));
      assert.ok(at >= 0, `the app's region ${h.box.map((v) => v.toFixed(2)).join(' ')} (${h.vertices} points) is one of the CLI's: ${left.map((c) => c.box.map((v) => v.toFixed(2)).join(' ')).join('; ')}`);
      left.splice(at, 1);
    }
    for (const [side, file] of [['app', app], ['cli', cli]] as const) {
      // Each is the pattern itself: named, type 1 (76) as ever, not solid and not associative (70, 71 = 0), with its two line families in the file.
      assert.deepEqual([...new Set(file.hatches.map((h) => `${h.name} ${h.type} ${h.solid} ${h.associative} ${h.families.length}`))], ['BRICKCUT2 1 0 0 2'], side);
      // And nothing else stands on the hatch layer: the strokes that draw the pattern on the sheet are not in the file.
      assert.deepEqual(file.loose, [], `${side}: no stroke of the pattern is written as a line`);
    }
    assert.deepEqual([...new Set(app.hatches.map((h) => h.layer))], [...new Set(cli.hatches.map((h) => h.layer))]);
    // The same pattern data: the scale (a pattern unit is a tenth of a metre, at the plans' scale on paper), and each line's angle, its step
    // to the next line and its dashes. A plan's y runs down the paper, so the 45 degree lines fall, as the sheet draws them.
    const data = (file: typeof app) => [...new Set(file.hatches.map((h) => `${h.scale.toFixed(3)} ${h.families.map((f) => `${f.angle} ${f.dx.toFixed(3)} ${f.dy.toFixed(3)} [${f.dashes.join(' ')}]`).join(' | ')}`))].sort();
    assert.deepEqual(data(app), data(cli));
    assert.ok(cli.hatches.every((h) => h.scale > 0 && h.families.every((f) => f.angle === -45)), `the pattern as the plan shows it (${data(cli).join('; ')})`);
  });

  // By element a line that is no element stayed on its pen layer (FRAME, TITLEBLOCK, VIEWPORT-LABELS, ...) on both sides. Each now has a
  // named layer for what it is (the engine's `PLAIN_LAYERS`), from the one table both writers read.
  it('by element, leave nothing on a pen layer and name the same layers on both sides', async () => {
    useDxfExportOptions.setState({ layers: 'element' });
    const app = entitiesOf(await appDxf());
    const cli = entitiesOf(await cliDxf(false, ['--dxf-layers', 'element']));
    const plain = new Set(['CUT', 'SEEN', 'HIDDEN', 'FILL', 'COLOUR', 'HATCH', 'MEMBRANE', 'SYMBOLS', 'SHEET', '0', 'REFERENCES', ...PLAIN_LAYERS.map(([source]) => source)]);
    for (const [side, file] of [['app', app], ['cli', cli]] as const) {
      assert.deepEqual(layersOf(file.entities).filter((l) => plain.has(l)), [], `${side}: nothing on a pen layer`);
      for (const layer of ['A-ANNO-TTLB-BRDR', 'A-ANNO-TTLB', 'A-ANNO-TITL', 'A-ANNO-SYMB', 'A-WALL-EXTR']) assert.ok(layersOf(file.entities).includes(layer), `${side}: ${layer} (${layersOf(file.entities).join(', ')})`);
      // The frame is the one outline on its layer, and the view titles are texts on theirs.
      assert.ok(file.entities.some((e) => e.layer === 'A-ANNO-TITL' && e.type === 'TEXT'), `${side}: the view titles`);
    }
    // What is no element is on the same named layers on both sides, and so are the door and window symbols.
    const sheetLayers = (file: typeof app) => layersOf(file.entities).filter((l) => l.startsWith('A-ANNO-') || l.endsWith('-SYMB'));
    assert.deepEqual(sheetLayers(cli), sheetLayers(app));
    // The element layers are not compared whole, because the two sides here do not cut the same drawing, by pen either (there the
    // elements below share CUT, SEEN and HIDDEN, so the first test cannot see it). The app's drawing in this test is the fixture's
    // (`discipline-plan-fixture.ts`, `cutOf`): every mesh of the model, so also its rooms (IfcSpace, A-AREA), its site (IfcSite, C-TOPO)
    // and what has a class the table does not name (X-ELEM). The CLI cuts the building's elements only (`buildingMeshes`, `model.ts`;
    // `storeyElementIds` leaves the spatial structure out) and contours the terrain on its own. And the CLI's plans come through the
    // engine's own cut and passes (`view-drawings.ts`), which keep hidden lines of the inner walls the fixture's cut does not give.
    // What this holds: every element layer the CLI's visible lines are on, the app has too; what only the app has is the fixture's extra
    // elements; what only the CLI has is a hidden twin of a layer both have.
    const elementLayers = (file: typeof app) => layersOf(file.entities).filter((l) => !sheetLayers(file).includes(l));
    const onlyCli = elementLayers(cli).filter((l) => !elementLayers(app).includes(l));
    const onlyApp = elementLayers(app).filter((l) => !elementLayers(cli).includes(l));
    assert.ok(onlyCli.every((l) => l.endsWith('-HIDD') && elementLayers(app).includes(l.slice(0, -'-HIDD'.length))), `only the CLI has: ${onlyCli.join(', ')}`);
    assert.ok(onlyApp.every((l) => /^(A-AREA|C-TOPO|X-ELEM)(-HIDD)?$/.test(l)), `only the app has: ${onlyApp.join(', ')}`);
    // The same texts on the title layer but the app's drawing numbers, as by pen (the first test).
    const titles = (file: typeof app) => textsOf(file.entities.filter((e) => e.layer === 'A-ANNO-TITL')).filter((t) => !/^\d+$/.test(t));
    assert.deepEqual(titles(cli), titles(app));
  });

  // By pen the same two files keep the pen layers, none of the named ones: the choice of layers changes nothing there.
  it('by pen, keep the frame, the title block and the view titles on their pen layers on both sides', async () => {
    const app = entitiesOf(await appDxf());
    const cli = entitiesOf(await cliDxf());
    const named = new Set(PLAIN_LAYERS.map(([, layer]) => layer));
    for (const [side, file] of [['app', app], ['cli', cli]] as const) {
      assert.deepEqual(layersOf(file.entities).filter((l) => named.has(l) || /^[ACSX]-/.test(l)), [], `${side}: no named layer`);
      for (const layer of ['FRAME', 'TITLEBLOCK', 'VIEWPORT-LABELS', 'CUT']) assert.ok(layersOf(file.entities).includes(layer), `${side}: ${layer}`);
    }
  });

  // By element the app wrote a wall's pattern on the wall's layer and the CLI on HATCH, joined across the walls' layers: the engine's hatch
  // pens carried no element tags. They do now (`materialPens`), so both write the same HATCHes on the same layers.
  it('by element, write a wall\'s material pattern on the wall\'s layer, the same HATCHes on both sides', async () => {
    useDxfExportOptions.setState({ layers: 'element' });
    const app = patternHatchesOf(await appDxf(undefined, 'BRICKCUT2'));
    const cli = patternHatchesOf(await cliDxf(true, ['--dxf-layers', 'element']));
    assert.ok(cli.hatches.length > 0, 'the CLI writes the walls\' hatch as HATCH entities');
    for (const [side, file] of [['app', app], ['cli', cli]] as const) {
      const layers = [...new Set(file.hatches.map((h) => h.layer))].sort();
      assert.ok(layers.length > 0 && layers.every((l) => /^A-WALL(-EXTR|-INTR)?$/.test(l)), `${side}: every pattern HATCH is on a wall layer (${layers.join(', ')})`);
      assert.deepEqual([...new Set(file.hatches.map((h) => h.name))], ['BRICKCUT2'], side);
    }
    // The model has external and internal walls of this material: both layers carry a HATCH, so the hatches are not joined into one layer's.
    assert.ok(new Set(cli.hatches.map((h) => h.layer)).size > 1, `the CLI's hatches are on more than one wall layer (${[...new Set(cli.hatches.map((h) => h.layer))].join(', ')})`);
    // The same regions on the same layers: every HATCH of the app stands where one of the CLI's on its layer does.
    assert.equal(app.hatches.length, cli.hatches.length, 'one HATCH per hatched cut face and layer, on both sides');
    const left = [...cli.hatches];
    for (const h of app.hatches) {
      const at = left.findIndex((c) => c.layer === h.layer && c.box.every((v, i) => Math.abs(v - h.box[i]) <= 0.05));
      assert.ok(at >= 0, `the app's region on ${h.layer} ${h.box.map((v) => v.toFixed(2)).join(' ')} is one of the CLI's: ${left.map((c) => `${c.layer} ${c.box.map((v) => v.toFixed(2)).join(' ')}`).join('; ')}`);
      left.splice(at, 1);
    }
  });

  // The way back for a reader that shows no HATCH pattern (FreeCAD 1.1.3 imports the file and draws none): `--dxf-hatches strokes` and
  // the app's DXF option "Strokes" write the pattern as the lines the sheet draws it with, as before the pattern HATCH, and the same lines.
  it('with hatches as strokes, write the wall\'s pattern as its strokes and no pattern HATCH, the same on both sides', async () => {
    useDxfExportOptions.setState({ hatches: 'strokes' });
    const app = await appDxf(undefined, 'BRICKCUT2');
    const cli = await cliDxf(true, ['--dxf-hatches', 'strokes']);
    for (const [side, file] of [['app', app], ['cli', cli]] as const) {
      assert.deepEqual(patternHatchesOf(file).hatches, [], `${side}: no pattern HATCH`);
      assert.ok(hatchStrokesOf(file).length > 50, `${side}: the pattern's strokes are on the hatch layer (${hatchStrokesOf(file).length})`);
    }
    // The same strokes, segment by segment to a fiftieth of a millimetre: the app may write two strokes that meet in line as one polyline
    // where the CLI writes two lines, and an end may differ in the last written digit.
    const left = hatchStrokesOf(cli);
    const near = (a: number[], b: number[]) => a.every((v, i) => Math.abs(v - b[i]) <= 0.02);
    for (const seg of hatchStrokesOf(app)) {
      const at = left.findIndex((c) => near(c, seg) || near(c, [seg[2], seg[3], seg[0], seg[1]]));
      assert.ok(at >= 0, `the app's stroke ${seg.map((v) => v.toFixed(2)).join(' ')} is one of the CLI's`);
      left.splice(at, 1);
    }
    assert.deepEqual(left, [], 'every stroke of the CLI is one of the app\'s');
  });
});

/** The stroke segments on the hatch layer of a DXF (`x0 y0 x1 y1`), a polyline's taken segment by segment. */
function hatchStrokesOf(dxf: string): number[][] {
  const l = dxf.split(/\r?\n/).map((v) => v.trim());
  const start = l.findIndex((v, i) => v === 'ENTITIES' && l[i - 1] === '2');
  const out: number[][] = [];
  let type = '', codes: [string, string][] = [];
  const flush = () => {
    if (codes.find(([c]) => c === '8')?.[1] !== 'HATCH' || (type !== 'LINE' && type !== 'LWPOLYLINE')) return;
    const n = (c: string) => codes.filter(([k]) => k === c).map(([, v]) => Number(v));
    if (type === 'LINE') { out.push([n('10')[0], n('20')[0], n('11')[0], n('21')[0]]); return; }
    const xs = n('10'), ys = n('20');
    for (let i = 1; i < xs.length; i++) out.push([xs[i - 1], ys[i - 1], xs[i], ys[i]]);
  };
  for (let i = start + 1; i + 1 < l.length && !(l[i] === '0' && l[i + 1] === 'ENDSEC'); i += 2) {
    if (l[i] === '0') { flush(); type = l[i + 1]; codes = []; } else codes.push([l[i], l[i + 1]]);
  }
  flush();
  return out;
}

/** Each ATTRIB of a DXF: the block its INSERT places (the one before it), its tag and its value. */
function attribsOf(dxf: string): { block: string; tag: string; value: string }[] {
  const l = dxf.split(/\r?\n/);
  const out: { block: string; tag: string; value: string }[] = [];
  let block = '';
  for (let i = 0; i + 1 < l.length; i += 2) {
    if (l[i].trim() !== '0' || !['INSERT', 'ATTRIB'].includes(l[i + 1].trim())) continue;
    const codes = new Map<string, string>();
    for (let j = i + 2; j + 1 < l.length && l[j].trim() !== '0'; j += 2) codes.set(l[j].trim(), l[j + 1]);
    if (l[i + 1].trim() === 'INSERT') block = codes.get('2') ?? '';
    else out.push({ block, tag: codes.get('2') ?? '', value: codes.get('1') ?? '' });
  }
  return out;
}

/** Each INSERT of a DXF's entities: its layer and the block it places. */
function insertsOf(dxf: string): { layer: string; block: string }[] {
  const l = dxf.split(/\r?\n/).map((v) => v.trim());
  const start = l.findIndex((v, i) => v === 'ENTITIES' && l[i - 1] === '2');
  const out: { layer: string; block: string }[] = [];
  for (let i = start + 1; i + 1 < l.length && !(l[i] === '0' && l[i + 1] === 'ENDSEC'); i += 2) {
    if (l[i] !== '0' || l[i + 1] !== 'INSERT') continue;
    const insert = { layer: '', block: '' };
    for (let j = i + 2; j + 1 < l.length && l[j] !== '0'; j += 2) {
      if (l[j] === '8') insert.layer = l[j + 1];
      if (l[j] === '2') insert.block = l[j + 1];
    }
    out.push(insert);
  }
  return out;
}

/** Each DIMENSION entity of a DXF: its layer, its own text (code 1) and the TEXT values its block draws. */
function dimensionsOf(dxf: string): { layer: string; text: string; kind: number; figures: string[] }[] {
  const l = dxf.split(/\r?\n/).map((v) => v.trim());
  const blocks = new Map<string, string[]>();
  const out: { layer: string; text: string; kind: number; figures: string[]; block: string }[] = [];
  let section = '', block = '', current: { type: string; codes: Map<string, string> } | null = null;
  const close = () => {
    if (!current) return;
    if (section === 'BLOCKS' && current.type === 'BLOCK') { block = current.codes.get('2') ?? ''; blocks.set(block, []); }
    if (section === 'BLOCKS' && current.type === 'TEXT') blocks.get(block)?.push(current.codes.get('1') ?? '');
    if (section === 'ENTITIES' && current.type === 'DIMENSION') out.push({ layer: current.codes.get('8') ?? '', text: current.codes.get('1') ?? '', kind: Number(current.codes.get('70') ?? 0) & 7, block: current.codes.get('2') ?? '', figures: [] });
  };
  for (let i = 0; i + 1 < l.length; i += 2) {
    if (l[i] === '0') {
      close();
      current = { type: l[i + 1], codes: new Map() };
    } else if (l[i] === '2' && current?.type === 'SECTION') section = l[i + 1];
    else current?.codes.set(l[i], l[i + 1]);
  }
  close();
  return out.map(({ block: name, ...d }) => ({ ...d, figures: blocks.get(name) ?? [] }));
}

/** The pattern HATCH entities of a DXF (not the solid ones), read from their group codes, and whatever else stands on their layers. */
function patternHatchesOf(dxf: string): { hatches: { layer: string; name: string; type: string; solid: string; associative: string; scale: number; families: { angle: number; dx: number; dy: number; dashes: number[] }[]; /** Its boundary's box (x0, y0, x1, y1) and how many points its loops have. */ box: number[]; vertices: number }[]; loose: string[] } {
  const l = dxf.split(/\r?\n/).map((v) => v.trim());
  const start = l.findIndex((v, i) => v === 'ENTITIES' && l[i - 1] === '2');
  const records: { type: string; codes: [string, string][] }[] = [];
  for (let i = start + 1; i + 1 < l.length && !(l[i] === '0' && l[i + 1] === 'ENDSEC'); i += 2) {
    if (l[i] === '0') records.push({ type: l[i + 1], codes: [] });
    else records[records.length - 1]?.codes.push([l[i], l[i + 1]]);
  }
  const one = (r: (typeof records)[number], code: string) => r.codes.find(([c]) => c === code)?.[1] ?? '';
  const hatches = records.filter((r) => r.type === 'HATCH' && one(r, '70') === '0').map((r) => {
    const families: { angle: number; dx: number; dy: number; dashes: number[] }[] = [];
    for (const [c, v] of r.codes.slice(r.codes.findIndex(([code]) => code === '78') + 1)) {
      const f = families[families.length - 1];
      if (c === '53') families.push({ angle: Number(v), dx: 0, dy: 0, dashes: [] });
      else if (c === '45' && f) f.dx = Number(v);
      else if (c === '46' && f) f.dy = Number(v);
      else if (c === '49' && f) f.dashes.push(Number(v));
    }
    // The boundary: the points (10, 20) from the first loop's count (93) to the hatch style (75), where the pattern's own data starts.
    const boundary = r.codes.slice(r.codes.findIndex(([code]) => code === '93'), r.codes.findIndex(([code]) => code === '75'));
    const xs = boundary.filter(([c]) => c === '10').map(([, v]) => Number(v));
    const ys = boundary.filter(([c]) => c === '20').map(([, v]) => Number(v));
    return { layer: one(r, '8'), name: one(r, '2'), type: one(r, '76'), solid: one(r, '70'), associative: one(r, '71'), scale: Number(one(r, '41')), families, box: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)], vertices: xs.length };
  });
  const layers = new Set(hatches.map((h) => h.layer));
  return { hatches, loose: records.filter((r) => layers.has(one(r, '8')) && r.type !== 'HATCH').map((r) => r.type) };
}
