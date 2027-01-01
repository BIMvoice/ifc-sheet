/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Drawing2D Generator - High-level orchestrator for 2D drawing generation
 *
 * Combines all components:
 * - Section cutting (GPU or CPU)
 * - Edge extraction
 * - Hidden line removal
 * - Hatching
 * - SVG export
 */

import type { MeshData } from '@ifc-lite/geometry';
import type {
  SectionConfig,
  Drawing2D,
  DrawingLine,
  CutSegment,
  Bounds2D,
  LineCategory,
  ProfileEntry,
  EntityKey,
} from './types.js';
import { DEFAULT_SECTION_CONFIG, makeEntityKey } from './types.js';
import { SectionCutter } from './section-cutter.js';
import { PolygonBuilder } from './polygon-builder.js';
import { EdgeExtractor } from './edge-extractor.js';
import { HiddenLineClassifier } from './hidden-line.js';
import { mergeDrawingLines } from './line-merger.js';
import type { GeneratorOptions } from './generator-options.js';
import { HatchGenerator } from './hatch-generator.js';
import { SVGExporter } from './svg-exporter.js';
import type { SVGExportOptions } from './svg-exporter.js';
import { GPUSectionCutter } from './gpu-section-cutter.js';
import { projectProfiles } from './profile-projector.js';
import { bandsWithEdgeTolerance, getViewDirectionForPlane } from './projection-bands.js';
import { HIDDEN_LINE_RESOLUTION, refineOutlineDepths } from './outline-depth.js';
import { BodyOutlines } from './body-outlines.js';
import { meshSilhouetteLines } from './silhouette-lines.js';
import { obliqueCreaseLines } from './oblique-creases.js';
import { roofBands, roofCreaseLines } from './roof-plan.js';
import { isFeatureElementType } from './feature-elements.js';
import { hiddenLineBounds, isPlanTerrain, terrainOutlineLines } from './terrain-outline.js';
import { projectionBandPieces, clipMeshToProjectionWindow, type ProjectionBandPiece } from './projection-clip.js';
import { removeCoveredOverhead } from './projection-overlap.js';
import { dropInsideCutFaces } from './cut-face-occlusion.js';
import { hidingOnly } from './see-through.js';
import { dropOutlierProjectionLines } from './projection-outliers.js';
import { boundsEmpty, boundsExtendLine } from './math.js';
import { inElementOrder } from './element-order.js';

export type { GeneratorOptions, GeneratorProgress } from './generator-options.js';

const DEFAULT_OPTIONS: GeneratorOptions = {
  useGPU: true,
  includeHiddenLines: true,
  includeProjection: true,
  includeEdges: true,
  mergeLines: true,
};

// ═══════════════════════════════════════════════════════════════════════════
// DRAWING GENERATOR CLASS
// ═══════════════════════════════════════════════════════════════════════════

export class Drawing2DGenerator {
  private gpuCutter: GPUSectionCutter | null = null;
  private cpuCutter: SectionCutter | null = null;
  private polygonBuilder = new PolygonBuilder();
  private edgeExtractor = new EdgeExtractor(30); // 30° crease angle
  private hiddenLineClassifier = new HiddenLineClassifier({ resolution: HIDDEN_LINE_RESOLUTION });
  private hatchGenerator = new HatchGenerator();
  private svgExporter = new SVGExporter();

  private gpuDevice: GPUDevice | null = null;
  private initialized = false;

  /**
   * Initialize the generator with optional GPU device
   */
  async initialize(gpuDevice?: GPUDevice): Promise<void> {
    if (gpuDevice) {
      this.gpuDevice = gpuDevice;
      this.gpuCutter = new GPUSectionCutter(gpuDevice);
      await this.gpuCutter.initialize(100000); // Initial capacity
    }
    this.initialized = true;
  }

  /**
   * Generate a complete 2D drawing from meshes
   */
  async generate(
    meshes: MeshData[],
    config: SectionConfig,
    options: Partial<GeneratorOptions> = {},
    profiles?: ProfileEntry[],
  ): Promise<Drawing2D> {
    const opts = { ...DEFAULT_OPTIONS, ...options };
    const startTime = performance.now();

    const report = (stage: string, progress: number) => opts.onProgress?.(stage, progress);
    // By element, whatever order they came in: a tie between two meshes falls the same way every time (`element-order.ts`).
    [meshes, profiles] = [inElementOrder(meshes), profiles && inElementOrder(profiles)];
    const tick = opts.onTick;

    // ─────────────────────────────────────────────────────────────────────────
    // STAGE 1: Section Cutting
    // ─────────────────────────────────────────────────────────────────────────
    report('cutting', 0);

    let cutSegments: CutSegment[];

    if (opts.useGPU && this.gpuCutter && this.gpuDevice && !config.plane.customPlane) {
      // GPU path. Falls back to CPU when a custom (face-picked) plane is
      // active because GPUSectionCutter still assumes cardinal axes —
      // generalising the GPU path is tracked as follow-up work; for now
      // CPU is fast enough on the FZK-Haus-class models the face-pick
      // UX targets.
      cutSegments = await this.gpuCutter.cutMeshes(meshes, config.plane);
    } else {
      // CPU path. Always rebuild the cutter so a switch from cardinal
      // to custom-plane (or between two different custom planes) takes
      // effect immediately — caching the instance keyed only on
      // existence, as the previous code did, would silently apply the
      // first config used for the lifetime of the generator.
      this.cpuCutter = new SectionCutter(config.plane);
      cutSegments = this.cpuCutter.cutSegments(meshes, tick).segments; // its polygons are built below, once (#863)
    }

    report('cutting', 1);

    // ─────────────────────────────────────────────────────────────────────────
    // STAGE 2: Polygon Reconstruction
    // ─────────────────────────────────────────────────────────────────────────
    report('polygons', 0);

    const unfilled = new Set<CutSegment>(), cutPolygons = this.polygonBuilder.buildPolygons(cutSegments, tick, unfilled);
    // Opaque base cross-section per multi-material entity, for the 3D overlay to
    // draw behind the per-layer fills (never see-through). Kept out of
    // `cutPolygons` so the flat 2D drawing / export / measure paths are untouched.
    const layerBaseCutPolygons = this.polygonBuilder.buildBasePolygons(cutSegments, tick);

    report('polygons', 1);

    // ─────────────────────────────────────────────────────────────────────────
    // STAGE 3: Convert Cut Segments to Drawing Lines
    // ─────────────────────────────────────────────────────────────────────────
    const cutLines: DrawingLine[] = cutSegments.map((seg) => ({
      line: { start: seg.p0_2d, end: seg.p1_2d },
      category: 'cut' as LineCategory,
      visibility: 'visible' as const,
      entityId: seg.entityId,
      ifcType: seg.ifcType,
      modelIndex: seg.modelIndex,
      depth: 0, ...(unfilled.has(seg) ? { unfilled: true as const } : {}),
    }));

    // ─────────────────────────────────────────────────────────────────────────
    // STAGE 4: Construction Projection Lines (issue #979)
    //
    // Project geometry BEYOND the cut into two architectural bands:
    //   • below the cut → VISIBLE  (thin solid)
    //   • above the cut → OVERHEAD (dashed, carried as `visibility:'hidden'`)
    //
    // Sources, picked per element to avoid double-drawing the same wall:
    //   • extruded-area solids → clean profile boundaries (`projectProfiles`)
    //   • everything else      → mesh SILHOUETTE outline (NOT crease edges,
    //     which draw every tessellation facet). Runs only when `includeEdges`.
    // ─────────────────────────────────────────────────────────────────────────
    let projectionLines: DrawingLine[] = [], bodies: BodyOutlines | undefined;

    if (opts.includeProjection) {
      report('edges', 0);

      const bands = bandsWithEdgeTolerance(config); // the band edge allowance, #628

      // Feature elements (IfcOpeningElement & the void/feature family) are
      // boolean operands, not building structure — they must never project
      // (issue #979 follow-up). Filter them from BOTH the profile path and the
      // silhouette path: dropping them only from profiles would push them onto
      // the silhouette path (they'd fall out of `coveredKeys` and their raw
      // mesh would then be silhouetted), so the two must be filtered together.
      // The Rust extractor already skips them at the source, but a CI-lagged
      // WASM bundle can still emit opening profiles, and opening MESHES always
      // reach `meshes` — so this TS filter is the load-bearing guard.
      const projectionProfiles = (config.clipProjectionBands ? undefined : profiles)?.filter((p) => !isFeatureElementType(p.ifcType) && !(opts.includeEdges && isPlanTerrain(p.ifcType, config.plane)));

      // Per-element dedup: elements with an extracted profile take their
      // projection from the clean profile path only; the silhouette fallback
      // skips them.
      const coveredKeys = new Set<EntityKey>();
      if (projectionProfiles && projectionProfiles.length > 0) {
        for (const profile of projectionProfiles) {
          coveredKeys.add(makeEntityKey(profile.modelIndex, profile.expressId));
        }
        projectionLines.push(...projectProfiles(projectionProfiles, config.plane, bands));
      }

      if (opts.includeEdges) {
        // Outline for non-extruded geometry (roofs, stairs, BReps) with no profile (#979); a plan's site has its own. Prefer the
        // winding-robust Rust `meshOutline2d` footprint when an outlineProvider is supplied; fall back per-mesh to the
        // normal-based silhouette (which can break on ifc-lite's unreliable winding).
        const meshesForSilhouette = meshes.filter(
          (m) =>
            !isFeatureElementType(m.ifcType) && !isPlanTerrain(m.ifcType, config.plane) &&
            !coveredKeys.has(makeEntityKey(m.modelIndex ?? 0, m.expressId)),
        );

        const viewDir = getViewDirectionForPlane(config.plane);

        // The outline provider contract is CARDINAL-only: it receives just
        // (axis, flipped) and returns contours and axisMin/axisMax in cardinal
        // projection space (the Rust `meshOutline2d` binding knows nothing of
        // custom planes). The depth raster and every other line producer work
        // in the custom tangent/bitangent basis when `customPlane` is set, so
        // provider output would be band-classified against the wrong offset
        // and occlusion-sampled against a raster in a DIFFERENT coordinate
        // system (PR #2644 review). Bypass the provider on custom planes and
        // take the silhouette path below, which is plane-aware end to end.
        // Do NOT "optimise" the provider back in here without making its
        // callback contract (and the WASM binding behind it) custom-basis
        // aware.
        const outlineProvider = config.plane.customPlane ? undefined : opts.outlineProvider;

        bodies = outlineProvider && new BodyOutlines(config.plane, outlineProvider, meshesForSilhouette, config.clipProjectionBands); // a body mapped thousands of times is outlined once (#913)
        for (const source of meshesForSilhouette) {
          tick?.();
          const reach = roofBands(source, config.plane, bands); // a roof the plan sees is drawn to its eaves (#490)
          const pieces: { mesh: MeshData; band?: ProjectionBandPiece['band'] }[] = !config.clipProjectionBands ? [{ mesh: source }]
            : bodies ? bodies.piecesOf(source, reach) : projectionBandPieces(source, config.plane, reach.below, reach.above);
          for (const { mesh, band } of pieces) { // each piece says its band: its f32 outline range cannot (#917)
            const outline = bodies?.outlineOf(mesh);
            const owner = { entityId: mesh.expressId, ifcType: mesh.ifcType ?? 'Unknown', modelIndex: mesh.modelIndex ?? 0 };
            const drawn = bodies && outline ? bodies.lines(outline, owner, reach, mesh, band)
              : meshSilhouetteLines(this.edgeExtractor, mesh, config.plane, reach, viewDir, {
                includeFeatureEdges: opts.includeFeatureEdges, clipPlanes: opts.clipPlanes, curvedOutlines: !opts.cameraView });
            // A wall's corners seen at an angle are inside its outline (#831); a view drawing every crease has them already.
            projectionLines.push(...drawn, ...(opts.includeFeatureEdges ? [] : obliqueCreaseLines(this.edgeExtractor, mesh, config.plane, reach, viewDir, drawn)));
            projectionLines.push(...roofCreaseLines(mesh, config.plane, reach)); // a roof's ridges, hips and valleys (#490)
          }
        }
        projectionLines = projectionLines.concat(terrainOutlineLines(this.edgeExtractor, meshes, config.plane, bands)); // never spread: a terrain's lines are many
      }

      // Drop artifact lines abnormally longer than the drawing (cut area ∪ mesh footprint).
      projectionLines = dropOutlierProjectionLines(projectionLines, this.computeBounds(cutLines), meshes, config.plane);

      if (config.clipProjectionBands && config.plane.axis === 'y' && !config.plane.customPlane) {
        projectionLines = removeCoveredOverhead(projectionLines);
      }
      report('edges', 1);
    }

    // ─────────────────────────────────────────────────────────────────────────
    // STAGE 5: Hidden Line Removal
    // ─────────────────────────────────────────────────────────────────────────
    // Caller-supplied rim lines (issue #2042) are classifiable like projection
    // lines despite their 'cut' category — see `GeneratorOptions.extraLines`.
    const extraLines = opts.extraLines ?? [];
    const classifiable = [...extraLines, ...projectionLines];
    let allLines = [...cutLines, ...classifiable];

    if ((opts.includeHiddenLines || config.clipProjectionBands) && classifiable.length > 0) {
      report('hidden', 0);

      // The depth buffer's bounds: a plan's terrain is left out, so a wide plot does not coarsen the building's pixels.
      const bounds = hiddenLineBounds(allLines, config.plane);

      // The band's own edge allowance (#628): a plan's floor slab exactly at the band's bottom is in the lines' band, so
      // it occludes too. Without it the app's cut (1.2000000000000002 m) clipped the slab top out of the raster while the
      // engine's (1.2 m) kept it, and the edges an occluder's own surface lets through differed between the two.
      const occluderDepth = config.clipProjectionBands
        ? bandsWithEdgeTolerance(config).below
        : Math.max(config.projectionDepth, config.projectionBelowDepth ?? config.projectionDepth,
          config.projectionAboveDepth ?? config.projectionDepth);
      const hiding = hidingOnly(meshes, opts.seeThrough, (m) => m.expressId);
      const occluders = config.clipProjectionBands
        ? hiding.map((mesh) => { tick?.(); return bodies ? bodies.occluderOf(mesh, occluderDepth) : clipMeshToProjectionWindow(mesh, config.plane, 0, occluderDepth); })
          .filter((mesh): mesh is MeshData => mesh !== null)
        : hiding;
      this.hiddenLineClassifier.buildDepthBuffer(opts.extraOccluders?.length ? [...occluders, ...opts.extraOccluders] : occluders, config.plane, occluderDepth, bounds, opts.hiddenLineEdgeTolerancePx ?? 0, tick);

      // Occlusion only DOWNGRADES visible → hidden; it can never reveal an
      // already-dashed OVERHEAD line. So classify the visible (below-cut) projection lines and pass overhead
      // lines through unchanged: otherwise an unoccluded overhead beam would be re-marked 'visible' (solid).
      //
      // The split is by SOURCE (`classifiable` vs the cutter's own `cutLines`), not by
      // category: `extraLines` carry `category: 'cut'` yet must be classified. Filtering `allLines` on `category !== 'cut'`
      // would both skip them AND drop them from the recombination below.
      const toClassify = classifiable.filter((l) => l.visibility === 'visible');
      const passthrough = classifiable.filter((l) => l.visibility !== 'visible');
      // A cut face hides what lies behind it, though it is not in the depth buffer: the pieces inside one are left out (#749).
      const classified = dropInsideCutFaces(this.hiddenLineClassifier.applyVisibility(refineOutlineDepths(toClassify, bounds, (l) => this.hiddenLineClassifier.coveredByItself(l), tick, (l, floor) => this.hiddenLineClassifier.hiddenAtOrBehind(l, floor)), tick), hidingOnly(cutPolygons, opts.seeThrough, (p) => p.entityId), undefined, tick);
      // SDK hidden-output filtering applies to occlusion results. Existing
      // overhead outlines keep their dashed convention even with HLR off.
      const classifiedLines = config.clipProjectionBands && !opts.includeHiddenLines
        ? classified.filter(line => line.visibility !== 'hidden') : classified;

      // Recombine with cut lines (always visible) + overhead pass-through.
      allLines = [...cutLines, ...classifiedLines, ...passthrough];

      report('hidden', 1);
    }

    // ─────────────────────────────────────────────────────────────────────────
    // STAGE 6: Line Merging
    // ─────────────────────────────────────────────────────────────────────────
    if (opts.mergeLines) {
      report('merging', 0);
      allLines = mergeDrawingLines(allLines, {}, tick);
      report('merging', 1);
    }

    // ─────────────────────────────────────────────────────────────────────────
    // FINALIZE
    // ─────────────────────────────────────────────────────────────────────────
    const bounds = this.computeBounds(allLines);
    const processingTimeMs = performance.now() - startTime;

    // Count line categories
    const cutLineCount = allLines.filter((l) => l.category === 'cut').length;
    const projectionLineCount = allLines.filter((l) => l.category === 'projection').length;
    const hiddenLineCount = allLines.filter((l) => l.visibility === 'hidden').length;
    const silhouetteLineCount = allLines.filter((l) => l.category === 'silhouette').length;

    report('complete', 1);

    return {
      config,
      lines: allLines,
      cutPolygons,
      layerBaseCutPolygons,
      projectionPolygons: [], // TODO: implement projection polygon extraction
      bounds,
      stats: {
        cutLineCount,
        projectionLineCount,
        hiddenLineCount,
        silhouetteLineCount,
        polygonCount: cutPolygons.length,
        totalTriangles: meshes.reduce((sum, m) => sum + m.indices.length / 3, 0),
        processingTimeMs,
      },
    };
  }

  /**
   * Export drawing to SVG string
   */
  exportSVG(drawing: Drawing2D, options?: SVGExportOptions): string {
    return this.svgExporter.export(drawing, options);
  }

  /**
   * Generate hatching lines for cut polygons
   */
  generateHatching(drawing: Drawing2D): DrawingLine[] {
    const hatchResults = this.hatchGenerator.generateHatches(
      drawing.cutPolygons,
      drawing.config.scale
    );

    const hatchLines: DrawingLine[] = [];
    for (const result of hatchResults) {
      for (const hatchLine of result.lines) {
        hatchLines.push({
          line: hatchLine.line,
          category: 'annotation',
          visibility: 'visible',
          entityId: hatchLine.entityId,
          ifcType: hatchLine.ifcType,
          modelIndex: hatchLine.modelIndex,
          depth: 0,
        });
      }
    }

    return hatchLines;
  }

  /**
   * Compute bounds from lines
   */
  private computeBounds(lines: DrawingLine[]): Bounds2D {
    let bounds = boundsEmpty();

    for (const line of lines) {
      bounds = boundsExtendLine(bounds, line.line);
    }

    return bounds;
  }

  /**
   * Dispose GPU resources
   */
  dispose(): void {
    if (this.gpuCutter) {
      this.gpuCutter.destroy();
      this.gpuCutter = null;
    }
    this.gpuDevice = null;
    this.initialized = false;
  }
}

// ═══════════════════════════════════════════════════════════════════════════
// CONVENIENCE FUNCTIONS
// ═══════════════════════════════════════════════════════════════════════════

/**
 * Create a section configuration from simple parameters
 */
export function createSectionConfig(
  axis: 'x' | 'y' | 'z',
  position: number,
  options: Partial<Omit<SectionConfig, 'plane'>> = {}
): SectionConfig {
  return {
    plane: {
      axis,
      position,
      flipped: false,
    },
    ...DEFAULT_SECTION_CONFIG,
    ...options,
  };
}

/**
 * Quick helper to generate a floor plan
 */
export async function generateFloorPlan(
  meshes: MeshData[],
  elevation: number,
  options?: Partial<GeneratorOptions>
): Promise<Drawing2D> {
  const generator = new Drawing2DGenerator();
  try {
    await generator.initialize();

    const config = createSectionConfig('y', elevation, {
      projectionDepth: 3, // 3 meters below cut
      scale: 100,
    });

    return await generator.generate(meshes, config, options);
  } finally {
    generator.dispose();
  }
}

/**
 * Quick helper to generate a section
 */
export async function generateSection(
  meshes: MeshData[],
  axis: 'x' | 'z',
  position: number,
  options?: Partial<GeneratorOptions>
): Promise<Drawing2D> {
  const generator = new Drawing2DGenerator();
  try {
    await generator.initialize();

    const config = createSectionConfig(axis, position, {
      projectionDepth: 10,
      scale: 100,
    });

    return await generator.generate(meshes, config, options);
  } finally {
    generator.dispose();
  }
}
