/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The 3D view's render loop and its preset-view keys turn by the drawings' rotation, not the site's alone. The building
 * here is the one of `site-against-walls.ifc`: its site turned 30 degrees, its walls square to the world (the building
 * turned back against the site), so its drawings are square. On main the loop handed the renderer the site's 30 degrees,
 * so a front elevation opened in 3D was clipped on the diagonal while its drawing was square, and the front key looked at
 * a corner. The loop is driven by a hand-rolled rAF (as `useAnimationLoop.renderThrow.test.tsx`); `render()` is the spy.
 */

import '@/test/setup-dom.js';
import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { useRef } from 'react';
import type { CoordinateInfo, GeometryResult, MeshData } from '@ifc-lite/geometry';
import type { Renderer, RenderOptions } from '@ifc-lite/renderer';
import { render, cleanup, press } from '@/test/render.js';
import { useViewerStore } from '@/store';
import { publishDrawingRuntime } from '@/lib/drawing/drawing-runtime';
import { useAnimationLoop, type UseAnimationLoopParams } from './useAnimationLoop.js';
import { useKeyboardControls, type UseKeyboardControlsParams } from './useKeyboardControls.js';

const THIRTY = Math.PI / 6;
const BOUNDS = { min: { x: -1, y: 0, z: -1 }, max: { x: 9, y: 3, z: 7 } };
/** The 3D view's own coordinate info: the site's 30 degrees, as the file states it. */
const COORDINATES: CoordinateInfo = { originShift: { x: 0, y: 0, z: 0 }, originalBounds: BOUNDS, shiftedBounds: BOUNDS, hasLargeCoordinates: false, buildingRotation: THIRTY };

/** A wall as a box in the viewer frame (Y up): 8 m along x, 3 m high, 0.2 m thick, at z. */
function wallAlongX(expressId: number, z: number): MeshData {
  const [x0, x1, y0, y1, z0, z1] = [0, 8, 0, 3, z, z + 0.2];
  const positions = new Float32Array([x0, y0, z0, x1, y0, z0, x1, y1, z0, x0, y1, z0, x0, y0, z1, x1, y0, z1, x1, y1, z1, x0, y1, z1]);
  const indices = new Uint32Array([0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 4, 7, 0, 7, 3, 1, 2, 6, 1, 6, 5, 3, 7, 6, 3, 6, 2, 0, 1, 5, 0, 5, 4]);
  return { expressId, ifcType: 'IfcWall', positions, normals: new Float32Array(positions.length), indices, color: [0.8, 0.8, 0.8, 1] };
}

/** Walls square to the world under a site that states 30 degrees, in the drawing runtime as `DrawingRuntimeHost` publishes it. */
function publishSiteAgainstWalls(): void {
  const geometryResult: GeometryResult = { meshes: [wallAlongX(1, 0), wallAlongX(2, 5.8)], totalTriangles: 24, totalVertices: 16, coordinateInfo: COORDINATES };
  publishDrawingRuntime({ geometryResult, sourceCoordinateInfo: COORDINATES, generateDrawing: async () => {}, isRegenerating: false });
}

let initialState: ReturnType<typeof useViewerStore.getState>;
beforeEach(() => {
  initialState = useViewerStore.getState();
  publishSiteAgainstWalls();
});
afterEach(() => {
  cleanup();
  publishDrawingRuntime(null);
  useViewerStore.setState(initialState, true);
});

// ---- the render loop -------------------------------------------------------

let queued: FrameRequestCallback[] = [];
let now = 0;
const realRaf = globalThis.requestAnimationFrame;
const realCancel = globalThis.cancelAnimationFrame;

function step(): void {
  const due = queued;
  queued = [];
  now += 16;
  for (const cb of due) cb(now);
}

function spyRenderer(calls: RenderOptions[]): Renderer {
  let requested = true;
  const camera = { update: () => false, getRotation: () => ({ azimuth: 0, elevation: 0 }), getPosition: () => ({ x: 0, y: 0, z: 0 }), getDistance: () => 10 };
  const scene = { hasQueuedMeshes: () => false, hasResidencyRestoreWork: () => false, takeDeferredBatchUpload: () => false, getColorOverrides: () => null };
  return {
    getCamera: () => camera,
    getScene: () => scene,
    getGPUDevice: () => ({}),
    getPipeline: () => ({}),
    peekRenderRequest: () => requested,
    consumeRenderRequest: () => { requested = false; },
    requestRender: () => { requested = true; },
    clearCaches: () => {},
    getModelBounds: () => null,
    render: (options: RenderOptions) => { calls.push(options); },
  } as unknown as Renderer;
}

/** The loop's inputs, made once (a harness that made them on every render would restart the loop's effect). */
function loopParams(renderer: Renderer): UseAnimationLoopParams {
  const ref = <T,>(current: T) => ({ current });
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const front = { ...useViewerStore.getState().sectionPlane, axis: 'front' as const, position: 50, enabled: true, flipped: false, box: undefined, custom: undefined };
  return {
    canvasRef: ref(canvas),
    rendererRef: ref(renderer),
    isInitialized: true,
    animationFrameRef: ref(null),
    lastFrameTimeRef: ref(0),
    mouseIsDraggingRef: ref(false),
    activeToolRef: ref('select'),
    terrainClipYRef: ref(null),
    hiddenEntitiesRef: ref(new Set<number>()),
    isolatedEntitiesRef: ref(null),
    ghostExceptEntitiesRef: ref(null),
    selectedEntityIdRef: ref(null),
    selectedModelIndexRef: ref(undefined),
    clearColorRef: ref([1, 1, 1, 1]),
    visualEnhancementRef: ref({ enabled: false }),
    environmentRef: ref({}),
    sunShadowsRef: ref(null),
    sectionPlaneRef: ref(front),
    sectionRangeRef: ref({ min: -1, max: 7 }),
    selectedEntityIdsRef: ref(undefined),
    clashHighlightColorsRef: ref(null),
    coordinateInfoRef: ref(COORDINATES),
    isInteractingRef: ref(false),
    lastCameraStateRef: ref(null),
    updateCameraRotationRealtime: () => {},
    calculateScale: () => {},
    updateMeasurementScreenCoords: () => {},
    hasPendingMeasurements: () => false,
  } as unknown as UseAnimationLoopParams;
}

function LoopHarness({ params }: { params: UseAnimationLoopParams }) {
  const rendererRef = useRef(params.rendererRef.current);
  useAnimationLoop({ ...params, rendererRef });
  return null;
}

describe('useAnimationLoop: a front cut of a building square to the world is not turned by its site\'s rotation', () => {
  beforeEach(() => {
    queued = [];
    now = 0;
    globalThis.requestAnimationFrame = ((cb: FrameRequestCallback) => { queued.push(cb); return queued.length; }) as typeof globalThis.requestAnimationFrame;
    globalThis.cancelAnimationFrame = (() => { queued = []; }) as typeof globalThis.cancelAnimationFrame;
  });
  afterEach(() => {
    globalThis.requestAnimationFrame = realRaf;
    globalThis.cancelAnimationFrame = realCancel;
  });

  it('hands the renderer the front cut with the drawings\' rotation, 0, not the site\'s 30 degrees', () => {
    useViewerStore.getState().setSectionVisible(true);
    const calls: RenderOptions[] = [];
    render(<LoopHarness params={loopParams(spyRenderer(calls))} />);
    step();
    assert.ok(calls.length >= 1, 'a frame was rendered');
    const last = calls[calls.length - 1];
    assert.equal(last.sectionPlane?.axis, 'front', 'the front cut is drawn');
    assert.equal(last.buildingRotation, 0);
  });
});

// ---- the preset-view keys ----------------------------------------------------

function KeysHarness({ rotations }: { rotations: (number | undefined)[] }) {
  const rendererRef = useRef({
    getCamera: () => ({
      setPresetView: (_view: string, _bounds: unknown, rotation?: number) => { rotations.push(rotation); },
      getRotation: () => ({ azimuth: 0, elevation: 0 }),
      frameBounds: () => {},
      zoomExtent: () => {},
      zoom: () => {},
      pan: () => {},
      moveFirstPerson: () => {},
      setRotation: () => {},
    }),
    requestRender: () => {},
  } as unknown as UseKeyboardControlsParams['rendererRef']['current']);
  useKeyboardControls({
    rendererRef,
    isInitialized: true,
    keyboardHandlersRef: useRef({ handleKeyDown: null, handleKeyUp: null }),
    firstPersonModeRef: useRef(false),
    geometryBoundsRef: useRef(BOUNDS),
    coordinateInfoRef: useRef<CoordinateInfo | undefined>(COORDINATES),
    geometryRef: useRef([]),
    selectedEntityIdRef: useRef(null),
    hiddenEntitiesRef: useRef(new Set()),
    isolatedEntitiesRef: useRef(null),
    selectedModelIndexRef: useRef(undefined),
    clearColorRef: useRef([0, 0, 0, 1]),
    activeToolRef: useRef('select'),
    sectionPlaneRef: useRef(null as never),
    sectionRangeRef: useRef(null),
    updateCameraRotationRealtime: () => {},
    calculateScale: () => {},
  });
  return null;
}

describe('useKeyboardControls: the front key faces a facade of a building square to the world, not a corner', () => {
  it('3 (front view) hands the camera the drawings\' rotation, 0, not the site\'s 30 degrees', () => {
    const rotations: (number | undefined)[] = [];
    render(<KeysHarness rotations={rotations} />);
    press(window, '3');
    assert.deepEqual(rotations, [0]);
  });
});
