/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * #994: the drawing check with two models loaded and one of them hidden draws its plans as the app does. The app scopes a plan to
 * the storey it cuts only with one model loaded (`useDrawingGeneration`: `models.size <= 1`), hidden models counted; the check was
 * handed the one model shown alone, so the engine scoped the plan and saw less overhead than the app's tab.
 *
 * The models are the hand-written federated pair (`test/fixtures/federated/`), the architecture with a beam added on Level 1, high
 * above that storey's floor (`archWithBeam`). From the Level 0 plan the beam lies above where the storey above begins: a plan scoped
 * to its storey leaves it out, an unscoped one draws it dashed, overhead. With the structure hidden the app draws the beam, so the
 * check's Level 0 plan draws more overhead than it does with the structure closed, when the app (one model loaded) leaves the beam
 * out as well.
 *
 * With every model hidden the check draws nothing and says so: that every model is hidden, not that none is open.
 */

import '@/test/setup-dom.js';
import { after, afterEach, before, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { Drawing2D } from '@ifc-lite/drawing-2d';
import { drawProjectForCheck, modelOfStores } from '@bimvoice/ifcsheet/drawing-check-run';
import { DrawingFaultList } from '@/components/viewer/sheets/DrawingFaultList';
import { PANEL_SKIN } from '@/components/viewer/sheets/set-skin';
import { serializeProject } from '@/project/project-file';
import { projectDocument } from '@/project/project-store';
import { useViewDrawings } from '@/project/view-drawings';
import { useViewerStore, type FederatedModel } from '@/store';
import { toGlobalIdFromModels } from '@/store/globalId';
import { layOutLoadedSet } from '@/test/drawing-check-fixture';
import { WASM_BUILT, drawView, loadFederated, planOf } from '@/test/federated-pair';
import { cleanup, click, render, waitFor } from '@/test/render.js';
import { checkAppDrawings, forgetDrawnSheets } from './drawing-faults';
import { checkModels, openedForCheck } from './drawing-models';

const skip = WASM_BUILT ? false : 'the wasm bundle is not built: run `pnpm build:wasm:fetch`';
const FIXTURES = new URL('../test/fixtures/federated/', import.meta.url);
const DRAWN_MS = 600_000;
/** The beam's express id in `archWithBeam`. */
const BEAM = 99;
/** How far outside its viewport's box a run of the plan may reach, paper mm. */
const EDGE_MM = 0.5;

/**
 * arch.ifc with a beam on Level 1 (whose floor, 3 m, wall C sets): 0.3 m deep from 4.0 m, x 0.6 to 3.0 and y 2.9 to 3.1, over the
 * room walls A and B enclose and clear of their faces. The Level 0 plan cuts at 1.2 m, well below it.
 */
function archWithBeam(): Uint8Array {
  const text = readFileSync(fileURLToPath(new URL('arch.ifc', FIXTURES)), 'utf8');
  const contained = "#81=IFCRELCONTAINEDINSPATIALSTRUCTURE('2fedArchContainL100010',$,$,$,(#64),#33);";
  assert.ok(text.includes(contained), 'arch.ifc contains wall C in Level 1');
  return new TextEncoder().encode(text.replace(contained, [
    '#90=IFCCARTESIANPOINT((1.8,3.));',
    '#91=IFCAXIS2PLACEMENT2D(#90,#40);',
    "#92=IFCRECTANGLEPROFILEDEF(.AREA.,'Beam',#91,2.4,0.2);",
    '#93=IFCEXTRUDEDAREASOLID(#92,#13,#11,0.3);',
    "#94=IFCSHAPEREPRESENTATION(#15,'Body','SweptSolid',(#93));",
    '#95=IFCPRODUCTDEFINITIONSHAPE($,$,(#94));',
    '#96=IFCCARTESIANPOINT((0.,0.,1.));',
    '#97=IFCAXIS2PLACEMENT3D(#96,#11,#12);',
    '#98=IFCLOCALPLACEMENT(#27,#97);',
    `#${BEAM}=IFCBEAM('2fedArchBeam0000000010',$,'Beam 1',$,$,#98,#95,$,.BEAM.);`,
    `#81=IFCRELCONTAINEDINSPATIALSTRUCTURE('2fedArchContainL100010',$,$,$,(#64,#${BEAM}),#33);`,
  ].join('\n')));
}

/** The models of the store with `id` shown or hidden. */
function show(id: string, visible: boolean): void {
  useViewerStore.setState((s) => ({ models: new Map([...s.models].map(([key, m]) => [key, key === id ? { ...m, visible } : m])) }));
}

/** `view` as the app's tab draws it now, drawn afresh. */
async function appDrawing(view: ReturnType<typeof planOf>): Promise<Drawing2D> {
  useViewDrawings.setState({ byView: {} });
  return drawView(view);
}

/**
 * How long the dashed lines are (the HIDDEN pens: on a plan, what it sees overhead) that the check's sheet draws in `viewId`'s
 * viewport, paper mm. The models are handed to the engine as the check hands them (`checkModels`, `openedForCheck`).
 */
async function checkDashedMm(viewId: string): Promise<number> {
  const models = checkModels();
  assert.ok(!('refused' in models), `a model to check (${JSON.stringify(models)})`);
  const doc = projectDocument();
  const drawn = await drawProjectForCheck({ ...openedForCheck(models, doc.includeFarElements === true, modelOfStores), projectText: serializeProject(doc) });
  assert.ok(drawn, 'the check draws the sheets');
  const sheet = drawn.sheets.find((s) => s.viewports.some((v) => v.viewId === viewId));
  const port = sheet?.viewports.find((v) => v.viewId === viewId);
  assert.ok(sheet && port, 'a sheet prints the plan');
  const { box } = port;
  const inside = (p: { x: number; y: number }): boolean => p.x >= box.x - EDGE_MM && p.x <= box.x + box.w + EDGE_MM && p.y >= box.y - EDGE_MM && p.y <= box.y + box.h + EDGE_MM;
  let mm = 0;
  for (const pen of sheet.pens) {
    if (pen.layer !== 'HIDDEN') continue;
    for (const run of pen.runs) if (run.every(inside)) for (let i = 1; i < run.length; i++) mm += Math.hypot(run[i].x - run[i - 1].x, run[i].y - run[i - 1].y);
  }
  return mm;
}

function button(root: Element, label: RegExp): HTMLButtonElement {
  const found = [...root.querySelectorAll('button')].find((b) => label.test(b.textContent ?? ''));
  assert.ok(found, `a button ${label}`);
  return found as HTMLButtonElement;
}

describe('the drawing check with two models loaded and one hidden draws its plans as the app does (#994)', { skip }, () => {
  /** The two models as the load left them, both shown: each test starts from them. */
  let loaded: ReadonlyMap<string, FederatedModel>;
  before(async () => {
    await loadFederated([
      { id: 'arch', name: 'arch.ifc', bytes: archWithBeam() },
      { id: 'str', name: 'str.ifc', bytes: new Uint8Array(readFileSync(fileURLToPath(new URL('str.ifc', FIXTURES)))) },
    ]);
    layOutLoadedSet();
    loaded = useViewerStore.getState().models;
  });
  // The store as the app holds it with both loaded: the host active and its store the one `useIfc` reads (`addModel` sets it from
  // the first model). `loadFederated` leaves `ifcDataStore` null, and a plan drawn without it has no spatial hierarchy to scope
  // by, so the app's tab would be unscoped for that reason and not for the one this file is about (`models.size <= 1`).
  beforeEach(() => useViewerStore.setState({ models: new Map(loaded), activeModelId: 'arch', ifcDataStore: loaded.get('arch')?.ifcDataStore ?? null }));
  afterEach(() => cleanup());
  after(() => forgetDrawnSheets());

  it('sees the beam above the storey on the Level 0 plan when the app does, and not when the app does not', { timeout: 4 * DRAWN_MS }, async () => {
    const plan = planOf('Level 0');
    const beamId = toGlobalIdFromModels(useViewerStore.getState().models, 'arch', BEAM);
    const beamLines = (d: Drawing2D): number => d.lines.filter((l) => l.entityId === beamId).length;

    // Two models loaded, the structure hidden: the app draws the plan unscoped, the beam overhead.
    show('str', false);
    assert.ok(beamLines(await appDrawing(plan)) > 0, 'with a model hidden the app draws the beam overhead on the Level 0 plan');
    const hidden = await checkDashedMm(plan.id);

    // The structure closed, one model loaded: the app scopes the plan to its storey, and the beam is not drawn. The store as
    // closing it leaves it (`removeModel`: the models left, and `ifcDataStore` the active one's, `dataSlice.teardown`).
    const arch = useViewerStore.getState().models.get('arch');
    assert.ok(arch, 'the architecture is loaded');
    useViewerStore.setState({ models: new Map([['arch', arch]]), activeModelId: 'arch', ifcDataStore: arch.ifcDataStore });
    assert.equal(beamLines(await appDrawing(plan)), 0, 'with one model loaded the app scopes the plan to its storey');
    const alone = await checkDashedMm(plan.id);

    // The same architecture shown both times: what the check draws more with a model hidden is the beam the app draws then.
    // Either half of the fix reverted turns this red, and the same way: the check then draws the architecture alone with the
    // structure hidden, scoped to its storey like the one-model plan, so `hidden` equals `alone`. Reverting `drawing-models.ts`
    // (`openedForCheck` hands over `linked: []` when `several`) gives the engine no `linked` at all; reverting `drawing-check-run.ts`
    // (it joins whenever `linked !== undefined`, empty included) leaves an empty `linked` unjoined, and an unjoined model's plan
    // is the one the engine scopes.
    assert.ok(hidden > alone + 1, `the check's Level 0 plan draws the beam overhead with a model hidden, as the app does (${hidden.toFixed(1)} mm dashed, ${alone.toFixed(1)} mm with one model loaded)`);
  });

  it('says that every model is hidden when every one is, and draws nothing', async () => {
    show('arch', false);
    show('str', false);
    assert.deepEqual(await checkAppDrawings(), { refused: 'allHidden' });
    const ui = render(<DrawingFaultList nav={{ open: () => false }} skin={PANEL_SKIN} />);
    click(button(ui, /^Check the drawings$/));
    await waitFor(() => ui.querySelector('[role="alert"]') !== null, 'the check answers');
    assert.match(ui.querySelector('[role="alert"]')?.textContent ?? '', /Every model open is hidden/);
    assert.equal(ui.querySelectorAll('[data-fault-kind]').length, 0);
  });
});
