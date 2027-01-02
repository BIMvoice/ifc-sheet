/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The drawing of each view on a sheet, cut from the meshes by the section
 * generator (`@ifc-lite/drawing-2d`): a plan at its level's cut height, an
 * elevation on its plane outside the facade, a section on its own plane.
 * A 3D view that prints as vector lines is drawn as an axonometric, cut away
 * when it asks (`axonometric.ts`, the same function the app draws it with).
 * Unstyled: cut faces and visible lines only. The app styles its drawings
 * (pens, hatches, symbols, annotation) in `project/view-graphics.ts` and the
 * sheet components; that styling has not moved here yet.
 */

import { drawingInArea } from './drawing-crop.js';
import { containerIndexOf, meshesOfView, type ContainerIndex } from './container-index.js';
import { createSectionConfig, Drawing2DGenerator, inElementOrder, isSiteType, type Drawing2D, type SectionConfig } from '@ifc-lite/drawing-2d';
import type { MeshData } from '@ifc-lite/geometry';
import type { ModelExtent } from './drawing-set.js';
import type { ElevationDirection, PlanProjectView, ProjectLevel, ProjectView, SectionProjectPlane } from './document.js';
import { CUT_AXIS as AXIS, customPlaneCenter } from './section-plane.js';
import { drawAxonometricView, isVectorAxonometric } from './axonometric.js';
import * as IfcWasm from '@ifc-lite/wasm';
import { createMeshOutlineProvider, type MeshOutline2dFn } from './mesh-outline-provider.js';
import { drawingWithoutFarOverhead, drawingWithoutLowerFloor, viewCutOptions, viewShowsHidden } from './view-cut-options.js';
import { automaticDepthOfSpan, planLevelFloors, planProjectionBands, viewOverheadHeight, viewProjection } from './plan-projection.js';
import { levelFloorY, resolvePlanLevel } from './view-defaults.js';
import { drawingWithGround, groundLevelY, leftOutWithoutHidden } from './ground.js';
import { isTerrainMesh } from './contours.js';
import { predefinedTypeReader } from './terrain.js';
import type { IfcDataStore } from '@ifc-lite/parser';
import { turnDrawing, turnedPlane, viewTurn } from './plan-orientation.js';
import { roofTest } from './roof-overhead.js';
import { disciplineOmits, drawingWithout, leftOutIds } from './discipline-plan.js';
import { emptyDiscipline, type EmptyDiscipline } from './empty-discipline.js';
import type { DisciplineFacts } from './discipline-rule.js';
import { storeFactsReader, storeWallBearing } from './discipline-store-facts.js';
import { drawingWithOverheadRoof } from './roof-framing.js';

/** Where an elevation stands and which way it looks (`ELEVATION_PLANES` in the app's `project/view-plane.ts`). */
const ELEVATION_PLANES: Record<ElevationDirection, { axis: 'x' | 'z'; atMax: boolean; flipped: boolean }> = {
  south: { axis: 'z', atMax: true, flipped: false },
  north: { axis: 'z', atMax: false, flipped: true },
  east: { axis: 'x', atMax: true, flipped: false },
  west: { axis: 'x', atMax: false, flipped: true },
};

/** The Rust outline the app projects non-extruded geometry with; the runtime is initialised once a model is opened. */
const meshOutline2dFn = (IfcWasm as unknown as { meshOutline2d?: MeshOutline2dFn }).meshOutline2d;


/**
 * A vertical cut at `position` along `axis`, with the bands the app gives it (`planProjectionBands`, the automatic depth
 * of `automaticDepthOfSpan` when the view has none of its own, #627); `custom` anchors a plane that is not along an axis.
 */
function verticalConfig(
  view: ProjectView, axis: 'x' | 'y' | 'z', position: number, flipped: boolean, custom: SectionProjectPlane['custom'], extent: ModelExtent,
): SectionConfig {
  const { showConstructionProjection, constructionProjectionDepth } = viewProjection(view);
  const span = custom
    ? Math.hypot(extent.max.x - extent.min.x, extent.max.y - extent.min.y, extent.max.z - extent.min.z)
    : extent.max[axis] - extent.min[axis];
  const bands = planProjectionBands({
    depth: constructionProjectionDepth, projectionOn: showConstructionProjection, floors: null, position,
    axisMin: extent.min[axis], axisMax: extent.max[axis], down: axis === 'y', custom: !!custom, flipped, reflected: false,
    automaticDepth: showConstructionProjection && (custom || axis !== 'y') ? automaticDepthOfSpan(span) : null,
  });
  const config = createSectionConfig(axis, position, { ...bands, includeHiddenLines: false });
  config.plane.flipped = flipped;
  if (custom) {
    const origin = customPlaneCenter(custom);
    config.plane.customPlane = {
      normal: { x: custom.normal[0], y: custom.normal[1], z: custom.normal[2] },
      distance: custom.distance,
      origin: { x: origin[0], y: origin[1], z: origin[2] },
      tangent: { x: custom.tangent[0], y: custom.tangent[1], z: custom.tangent[2] },
      bitangent: { x: custom.bitangent[0], y: custom.bitangent[1], z: custom.bitangent[2] },
    };
  }
  return config;
}

/** A plane stored in world metres, with its custom plane anchored where the generator anchors it. */
function storedPlane(view: ProjectView, plane: SectionProjectPlane, extent: ModelExtent): SectionConfig {
  return verticalConfig(view, AXIS[plane.axis], plane.offset, plane.flipped, plane.custom, extent);
}

/**
 * A plan, as the app draws it: the bands are `planProjectionBands`, the function the app's hook calls, scoped to the
 * storey the cut sits in when the model's spatial hierarchy gives two or more floors (`floors`, from
 * `storeyFloorsOf`), and over the whole extent otherwise (#615, #623). A reflected plan looks up from its cut.
 */
function planConfig(view: PlanProjectView, cut: number, extent: ModelExtent, floors: readonly number[] | null, levels: readonly ProjectLevel[]): SectionConfig {
  const { showConstructionProjection, constructionProjectionDepth } = viewProjection(view);
  const bands = planProjectionBands({
    depth: constructionProjectionDepth, projectionOn: showConstructionProjection, floors, position: cut,
    axisMin: extent.min.y, axisMax: extent.max.y, down: true, custom: false, flipped: false, reflected: view.reflected === true,
    overhead: viewOverheadHeight(view), levelFloors: planLevelFloors(view, levels),
  });
  const config = createSectionConfig('y', cut, { ...bands, includeHiddenLines: false });
  if (view.reflected) config.plane.reflected = true;
  // A plan square to the building is drawn in its turned frame (`plan-orientation.ts`); the generator still cuts on the world's
  // axes (it reads no turn), and `generateViewDrawings` turns what it draws.
  config.plane = turnedPlane(config.plane, viewTurn(view, extent.square));
  return config;
}

/** The generator's settings for `view`, or `null` for a view with no plane (3D, drafting) or a plan whose level is gone. */
export function sectionConfigFor(view: ProjectView, levels: readonly ProjectLevel[], extent: ModelExtent, floors: readonly number[] | null = null): SectionConfig | null {
  switch (view.kind) {
    case 'plan': {
      const level = resolvePlanLevel(view, levels) ?? (levels.length === 0 ? view.level : undefined);
      if (!level) return null;
      // A cut above the model stays there and cuts nothing (#226).
      const cut = levelFloorY(level) + view.cutHeight;
      return planConfig(view, cut, extent, floors, levels);
    }
    case 'elevation': {
      if (view.interior) return storedPlane(view, view.interior.plane, extent);
      // An elevation square to a turned building looks along its own plane (`square-elevation.ts`).
      if (view.plane) return storedPlane(view, view.plane, extent);
      const { axis, atMax, flipped } = ELEVATION_PLANES[view.direction];
      const position = view.planeOffset ?? (atMax ? extent.max[axis] : extent.min[axis]);
      return verticalConfig(view, axis, position, flipped, undefined, extent);
    }
    case 'section':
      return storedPlane(view, view.plane, extent);
    default:
      return null;
  }
}

/** Whether a drawing holds nothing at all: no line, no cut face, no projected face. */
export const isEmptyDrawing = (d: Drawing2D): boolean => d.lines.length === 0 && d.cutPolygons.length === 0 && d.projectionPolygons.length === 0;

/** The terrain among `meshes` (`isTerrainMesh`, the one rule), told with the PredefinedType `dataStore` states; none without meshes. */
export function terrainMeshesOf(meshes: readonly MeshData[] | undefined, dataStore?: IfcDataStore | null): MeshData[] {
  const typeOf = dataStore ? predefinedTypeReader(dataStore) : undefined;
  return (meshes ?? []).filter((m) => isTerrainMesh(m, typeOf));
}

/** The site's own geometry among `meshes` (the ground an IfcSite is modelled with), which a plan is cut from beside the building. */
export function siteMeshesOf(meshes: readonly MeshData[] | undefined): MeshData[] {
  return (meshes ?? []).filter((m) => isSiteType(m.ifcType));
}

/**
 * The drawing of every view in `views` that has a plane, by view id. Views
 * whose drawing fails are left out and reported through `onError`. A plan
 * left with nothing to draw is reported through `onEmpty`. `floors` (`storeyFloorsOf`, from the model's spatial
 * hierarchy) scopes a plan's projection to its storey, as the app does.
 * `terrain` (`terrainMeshesOf`) is the ground the building stands on, which `meshes` leave out (#683): a section and a facade
 * elevation are cut from both and drawn with the ground as the app draws it (`drawingWithGround`: the earth cut, the ground line).
 * `site` (`siteMeshesOf`) is what a plan draws beside the building, as the app's plans show IfcSite; the sheet clips it to the plan.
 * A discipline plan (`view.discipline`) keeps the elements its discipline does, read in `dataStore` (`discipline-plan.ts`).
 */
export async function generateViewDrawings(
  views: readonly ProjectView[], meshes: MeshData[], levels: readonly ProjectLevel[], extent: ModelExtent,
  onError: (view: ProjectView, error: unknown) => void = () => {},
  onEmpty: (view: ProjectView, why: EmptyDiscipline | null) => void = () => {},
  floors: readonly number[] | null = null,
  terrain: readonly MeshData[] = [],
  dataStore: IfcDataStore | null = null,
  /** Called before each view is drawn, with how many are done: the caller's turn (a page repaints, a Cancel is read). What it throws stops the drawing. */
  turn?: (done: number, total: number) => Promise<void> | void,
  site: readonly MeshData[] = [],
  /** For meshes of several models joined (`joined-models.ts`), whose ids no one store knows: the containers, the roofs and a discipline plan's facts read in each model, in place of `dataStore`'s. */
  reads?: { containers?: ContainerIndex; isRoof?: (mesh: MeshData) => boolean; factsOf?: (id: number) => DisciplineFacts | null; silentWallsBear?: () => boolean },
  /** Given each discipline plan as it was before its elements were left out, and each detail before its crop: a plan's slot is sized to that, as the app's is, and DIMALL reads the openings of its walls, and a wall the crop cuts short, there. */
  onWhole?: (view: ProjectView, whole: Drawing2D) => void,
): Promise<Map<string, Drawing2D>> {
  const out = new Map<string, Drawing2D>();
  if (meshes.length === 0) return out;
  // By element (`inElementOrder`), as the generator cuts them: what is read from the same meshes beside the cut (a plan's
  // overhead roof, the ground) then meets them in that order too, whatever order they were given in.
  meshes = inElementOrder(meshes);
  terrain = inElementOrder([...terrain]);
  // A view limited to spatial containers (#933) is cut from what they keep, before the generator, so what is left out occludes nothing (as the app).
  const containers = reads?.containers ?? (dataStore ? containerIndexOf(dataStore) : undefined);
  const isRoof = reads?.isRoof;
  const factsOf = reads?.factsOf ?? (dataStore ? storeFactsReader(dataStore) : () => null);
  let silent: boolean | undefined;
  const silentWallsBear = reads?.silentWallsBear ?? (() => (silent ??= storeWallBearing(dataStore ? [dataStore] : []).bearing === 0));
  const generator = new Drawing2DGenerator();
  await generator.initialize();
  try {
    for (const [done, view] of views.entries()) {
      // Outside the view's own try: a turn that throws stops the set, it is not one view's failure.
      if (turn) await turn(done, views.length);
      if (isVectorAxonometric(view)) {
        try {
          // Hidden lines are classified and left out unless the view asks, as the app shows a 3D view (`view-appearance.ts`).
          const drawing = await drawAxonometricView([...meshesOfView(meshes, view.graphics, containers)], view, levels);
          out.set(view.id, view.showHidden ? drawing : { ...drawing, lines: drawing.lines.filter((l) => l.visibility !== 'hidden' && l.category !== 'hidden') });
        } catch (err) {
          onError(view, err);
        }
        continue;
      }
      const config = sectionConfigFor(view, levels, extent, floors);
      if (!config) continue;
      try {
        const projection = config.projectionDepth > 0;
        // Every view is cut as the app cuts it (`viewCutOptions`): hidden edges classified (an opaque wall hides what is behind
        // it and splits the lines it crosses, #6615) and the Rust outline of non-extruded geometry (#623, #627).
        const cut = viewCutOptions(projection, typeof meshOutline2dFn === 'function');
        // The ground is drawn in a section and a facade elevation (an interior elevation looks at a wall from inside).
        const viewMeshes = [...meshesOfView(meshes, view.graphics, containers)];
        const viewTerrain = [...meshesOfView(terrain, view.graphics, containers)];
        const grounded = viewTerrain.length > 0 && (view.kind === 'section' || (view.kind === 'elevation' && !view.interior));
        const viewSite = view.kind === 'plan' ? meshesOfView(site, view.graphics, containers) : [];
        const cutFrom = grounded ? [...viewMeshes, ...viewTerrain] : viewSite.length > 0 ? inElementOrder([...viewMeshes, ...viewSite]) : viewMeshes;
        const outlineProvider = cut.outline && typeof meshOutline2dFn === 'function' ? createMeshOutlineProvider(meshOutline2dFn) : undefined;
        // A discipline plan draws only what its discipline keeps: the rest is cut too, so the plan keeps its place, but hides nothing.
        const omits = disciplineOmits(view, levels, factsOf, silentWallsBear);
        const cutDrawing = await generator.generate(cutFrom, config, {
          includeHiddenLines: cut.includeHiddenLines, includeProjection: cut.includeProjection, includeEdges: cut.includeEdges, mergeLines: cut.mergeLines,
          outlineProvider, seeThrough: leftOutIds(cutFrom, omits),
        });
        // A roof above the cut is drawn by its whole footprint and without its framing, as the app draws it (`roof-framing.ts`).
        const raw = view.kind === 'plan' ? drawingWithOverheadRoof(cutDrawing, viewMeshes, config.plane, isRoof ?? roofTest(dataStore), outlineProvider) : cutDrawing;
        // A facade elevation without terrain stands on a ground line at the ground storey (as the app: `drawingWithGround`).
        const facade = view.kind === 'elevation' && !view.interior;
        const generated = grounded ? drawingWithGround(raw, view.kind as 'elevation' | 'section')
          : facade ? drawingWithGround(turnDrawing(raw, config.plane), 'elevation', { groundY: groundLevelY(levels) }) : turnDrawing(raw, config.plane);
        // The hidden lines it found are drawn unless the view leaves them out (`viewShowsHidden`, as the app; a facade's part
        // below its ground line is drawn hidden in every case, `leftOutWithoutHidden`), and a
        // plan that leaves the floor below out drops its dashed lines (as the app).
        const kept = viewShowsHidden(view) ? generated : { ...generated, lines: generated.lines.filter((l) => !leftOutWithoutHidden(l)) };
        // ... and leaves out what it sees overhead far from anything it cuts (as the app: `drawingWithoutFarOverhead`).
        const whole = view.kind === 'plan' ? drawingWithoutFarOverhead(drawingWithoutLowerFloor(kept, view)) : kept;
        // What the discipline leaves out is taken from the finished plan, as the app takes it (`viewOmits`).
        if (omits || view.detail) onWhole?.(view, whole);
        const drawing = omits ? drawingWithout(whole, omits) : whole;
        if (view.kind === 'plan' && isEmptyDrawing(drawing)) onEmpty(view, emptyDiscipline(view, levels, cutFrom.map((m) => m.expressId), factsOf, silentWallsBear));
        // A detail shows its area and an interior elevation its wall, as the app's do: the sheet centres the drawing on what is left, and the commands annotate that.
        out.set(view.id, drawingInArea(drawing, view));
      } catch (err) {
        onError(view, err);
      }
    }
  } finally {
    generator.dispose();
  }
  return out;
}
