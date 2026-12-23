/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The 3D view turns its preset views and its cardinal cuts by the drawings' rotation (`sceneRotation`,
 * `withCutRotation`), not by the site's alone. A site turned 30 degrees over a building turned back -30 has walls square
 * to the world: its drawings are square, so opening its front elevation in 3D must cut square too, the front preset
 * must face a facade, not a corner, and the 3D-view PDF must keep the half the screen keeps (#2042). Everything a
 * site's rotation decided before (walls that turn with it, too little wall to say otherwise, no meshes yet) stays as it was.
 *
 * The render loop (`useAnimationLoop`), the view cube (`Viewport`) and the keyboard presets (`useKeyboardControls`)
 * need a WebGPU renderer to mount; each hands its value straight from the functions tested here.
 */

import '@/test/setup-dom.js';
import { afterEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { GeometryResult, MeshData } from '@ifc-lite/geometry';
import type { Renderer } from '@ifc-lite/renderer';
import { useViewerStore } from '@/store/index.js';
import { fixtureModel, fixtureModels } from '@/test/store-fixture.js';
import { clearGlobalRefs, setGlobalCanvasRef, setGlobalRendererRef } from '@/hooks/useBCF.js';
import { publishDrawingRuntime } from '@/lib/drawing/drawing-runtime';
import { sectionRenderClip } from '@/lib/section/section-render-clip';
import { presetViewRotation } from '@/lib/preset-view-orientation';
import { readViewPdfSource } from '@/lib/export/view-pdf/view-pdf-export-source';
import { resolveKeptHalfSpace } from '@/lib/export/view-pdf/view-section-plane';
import { sceneRotation, withCutRotation } from './building-rotation';

const DEG = Math.PI / 180;
const THIRTY = 30 * DEG;
const BOUNDS = { min: { x: -10, y: 0, z: -10 }, max: { x: 10, y: 3, z: 10 } };

/** A wall as a box in the viewer frame (Y up), `len` long, 3 m high, 0.2 m thick, `along` metres off the origin across it, turned `deg` counter-clockwise seen from above in IFC XY (the viewer's z is IFC -y). */
function wall(expressId: number, len: number, deg: number, along = 0): MeshData {
  const c = Math.cos(deg * DEG), s = Math.sin(deg * DEG);
  const box = [[0, 0, 0], [len, 0, 0], [len, 3, 0], [0, 3, 0], [0, 0, 0.2], [len, 0, 0.2], [len, 3, 0.2], [0, 3, 0.2]];
  const positions = new Float32Array(box.flatMap(([x, y, z]) => [x * c + (z + along) * s, y, -x * s + (z + along) * c]));
  const indices = new Uint32Array([0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 4, 7, 0, 7, 3, 1, 2, 6, 1, 6, 5, 3, 7, 6, 3, 6, 2, 0, 1, 5, 0, 5, 4]);
  return { expressId, ifcType: 'IfcWall', positions, normals: new Float32Array(positions.length), indices, color: [0.8, 0.8, 0.8, 1] };
}

/** Two 8 m walls 5.8 m apart, turned `deg`: about 98 m² of wall faces on one direction, more than a room's worth. */
const twoWalls = (deg: number) => [wall(1, 8, deg), wall(2, 8, deg, 5.8)];

function geometry(meshes: MeshData[], buildingRotation: number): GeometryResult {
  return {
    meshes,
    totalTriangles: meshes.reduce((n, m) => n + m.indices.length / 3, 0),
    totalVertices: meshes.reduce((n, m) => n + m.positions.length / 3, 0),
    coordinateInfo: { originShift: { x: 0, y: 0, z: 0 }, originalBounds: BOUNDS, shiftedBounds: BOUNDS, hasLargeCoordinates: false, buildingRotation },
  };
}

/** The drawing runtime holding `g`, as `DrawingRuntimeHost` publishes it. */
function runtimeOf(g: GeometryResult): void {
  publishDrawingRuntime({ geometryResult: g, sourceCoordinateInfo: g.coordinateInfo, generateDrawing: async () => {}, isRegenerating: false });
}

/** A front cut (across Z) as the store holds it, shown. */
function frontCut() {
  return { ...useViewerStore.getState().sectionPlane, enabled: true, axis: 'front' as const, position: 50, flipped: false, box: undefined, custom: undefined };
}

describe('the 3D view turns by the drawings\' rotation, not the site\'s alone', () => {
  afterEach(() => publishDrawingRuntime(null));

  it('a site turned 30 degrees over walls square to the world: the front preset and a front cut are not turned', () => {
    runtimeOf(geometry(twoWalls(0), THIRTY));
    // On main: 30 degrees, the site's, and the front view looked at a corner.
    assert.equal(sceneRotation(THIRTY), 0);
    assert.equal(presetViewRotation('front', sceneRotation(THIRTY), false), 0);
    const clip = sectionRenderClip(true, frontCut(), null, 'select');
    assert.ok(clip.sectionPlane, 'the front cut is drawn');
    assert.equal(withCutRotation(clip, THIRTY).buildingRotation, 0);
  });

  it('walls that turn with their site: the site\'s own value, to its last digit, as before', () => {
    runtimeOf(geometry(twoWalls(30), THIRTY));
    assert.equal(sceneRotation(THIRTY), THIRTY);
    assert.equal(withCutRotation(sectionRenderClip(true, frontCut(), null, 'select'), THIRTY).buildingRotation, THIRTY);
  });

  it('one short askew wall under a turned site: the site\'s rotation stands', () => {
    runtimeOf(geometry([wall(1, 4, 10)], THIRTY));
    assert.equal(sceneRotation(THIRTY), THIRTY);
  });

  it('before the drawing runtime holds meshes: the 3D view\'s own site rotation', () => {
    assert.equal(sceneRotation(THIRTY), THIRTY);
    runtimeOf(geometry([], THIRTY));
    assert.equal(sceneRotation(THIRTY), THIRTY);
  });

  it('a cut the renderer does not turn (horizontal, a plane given by its normal, none) is handed the site\'s rotation untouched', () => {
    runtimeOf(geometry(twoWalls(0), THIRTY));
    assert.equal(withCutRotation({ sectionPlane: { axis: 'down' as const } }, THIRTY).buildingRotation, THIRTY);
    assert.equal(withCutRotation({ sectionPlane: { axis: 'front' as const, normal: [1, 0, 0], distance: 2 } }, THIRTY).buildingRotation, THIRTY);
    assert.equal(withCutRotation({}, THIRTY).buildingRotation, THIRTY);
  });
});

describe('the 3D-view PDF cuts where the renderer does (#2042)', () => {
  afterEach(() => {
    publishDrawingRuntime(null);
    clearGlobalRefs();
  });

  it('a front cut of a site turned 30 degrees over walls square to the world keeps a half square to the world', () => {
    const g = geometry(twoWalls(0), THIRTY);
    useViewerStore.setState({
      ...fixtureModels({ ...fixtureModel('m', { idOffset: 0 }), geometryResult: g }),
      hiddenEntities: new Set<number>(),
      isolatedEntities: null,
      classFilter: null,
      selectedStoreys: new Set<number>(),
      projectionMode: 'orthographic',
      activeTool: 'section',
      sectionPlane: frontCut(),
    });
    const camera = {
      getPosition: () => ({ x: 0, y: 1, z: 50 }), getTarget: () => ({ x: 0, y: 1, z: 0 }), getUp: () => ({ x: 0, y: 1, z: 0 }),
      getProjectionMode: () => 'orthographic' as const, getOrthoSize: () => 20, getDistance: () => 50, getFOV: () => Math.PI / 4,
      getSceneBounds: () => BOUNDS,
    };
    setGlobalRendererRef({ current: { getCamera: () => camera, getScene: () => ({ getAllInstancedMeshData: () => [] }) } as unknown as Renderer });
    setGlobalCanvasRef({ current: document.createElement('canvas') });
    runtimeOf(g);
    const source = readViewPdfSource(useViewerStore.getState());
    assert.ok(source.section, 'the cut resolves');
    assert.equal(source.section.buildingRotation, 0);
    const half = resolveKeptHalfSpace(source.section);
    // A front cut is across Z: unturned, its normal is the Z axis (turned by the site's 30 degrees it had an X part of 0.5).
    assert.ok(Math.abs(half.normal.x) < 1e-12, `normal x ${half.normal.x}`);
    assert.ok(Math.abs(Math.abs(half.normal.z) - 1) < 1e-12, `normal z ${half.normal.z}`);
  });
});
