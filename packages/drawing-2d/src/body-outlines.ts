/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The outline of each mesh of a drawing, asked of the outline provider once per body (`repeated-bodies.ts`, #913): a
 * copy is drawn from the outline of the body's first mesh, moved, and reads its own surface's depth from that mesh too.
 * What depends on where a copy stands stays its own: its band, its nearest depth, what hides it.
 */

import type { MeshData } from '@ifc-lite/geometry';
import { makeEntityKey } from './types.js';
import type { DrawingLine, EntityKey, Line2D, MeshOutline2D, Point2D, SectionPlaneConfig, Vec3 } from './types.js';
import type { GeneratorOptions } from './generator-options.js';
import { outlineBand, outlineSegments, outlineToProjectionLines, projectPointForPlane, signedDepth, type ProjectionBandDepths } from './projection-bands.js';
import { isWallType } from './oblique-creases.js';
import { isRoofType } from './roof-plan.js';
import { clipMeshToProjectionWindow, projectionBandPieces, type ProjectionBandPiece } from './projection-clip.js';
import { CopiedLine, withOwnSurfaceDepth, type SharedOutline } from './outline-depth.js';
import { RepeatedBodies, type PlacedBody, type RepeatedBody } from './repeated-bodies.js';

/** A mesh's outline: the provider's own, or a body's and where the mesh stands. */
export interface PlacedOutline {
  placed: PlacedPiece;
  outline: MeshOutline2D;
}

/** Where a mesh drawn whole, or a piece of a clipped one, stands. */
interface PlacedPiece extends PlacedBody {
  /** The body's mesh and the copy's own, unclipped: vertex `i` of the one is vertex `i` of the other (`endpointOf`). */
  vertices: { body: MeshData; copy: MeshData };
}

/** The pieces a body's first mesh was clipped to, and whether its copies are drawn from them (`sharesPieces`). */
interface ClippedBody { of: ProjectionBandPiece[]; below: number; above: number; shares?: boolean }

/** A body's outline as its copies share it. */
interface BodyOutline extends SharedOutline {
  /** The vertex each segment starts and ends at (`vertexOfEnds`). */
  ends: Int32Array;
}

const NOT_MOVED = { x: 0, y: 0, z: 0 };

export class BodyOutlines {
  /** The bodies of the meshes drawn whole. */
  private readonly bodies: RepeatedBodies;
  /** The bodies of the meshes before they are clipped: copies at one depth, which the same plane cuts alike. */
  private readonly clipped: RepeatedBodies;
  private readonly pieces = new Map<PlacedBody['body'], ClippedBody>();
  /** Where the pieces of a clipped mesh stand: each is its body's, or that moved as the whole mesh is. */
  private readonly placed = new Map<MeshData, PlacedPiece>();
  private readonly outlines = new Map<PlacedBody['body'], MeshOutline2D | null>();
  private readonly shared = new Map<PlacedBody['body'], BodyOutline>();
  /** The part of each mesh below the cut as far as `below`. */
  private readonly under = new Map<MeshData, { mesh: MeshData | null; below: number }>();

  /** How many of the meshes drawn are each element's. */
  private readonly meshesOf = new Map<EntityKey, number>();

  /** `clips`: whether meshes are clipped (`piecesOf`), and lines that cover each other told apart by 1e-7 (`removeCoveredOverhead`). */
  constructor(
    private readonly plane: SectionPlaneConfig, private readonly provider: NonNullable<GeneratorOptions['outlineProvider']>,
    meshes: readonly MeshData[], clips: boolean | undefined,
  ) {
    const rounds = (['x', 'y', 'z'] as const).filter((axis) => axis !== plane.axis);
    this.bodies = new RepeatedBodies(clips ? { rounds } : {});
    this.clipped = new RepeatedBodies({ level: plane.axis, rounds });
    for (const mesh of meshes) this.meshesOf.set(elementOf(mesh), (this.meshesOf.get(elementOf(mesh)) ?? 0) + 1);
  }

  /**
   * `projectionBandPieces` of `mesh`. Copies at the very same depth are clipped alike, so the pieces of one, moved, are
   * the pieces of the others; a copy at any other depth is clipped on its own. All the pieces of a mesh move by the same
   * vector from the same body's: what is drawn solid below the cut covers what is dashed above it to the last bit
   * (`removeCoveredOverhead`), as it does when both are outlined from the mesh itself. An element of several meshes is
   * clipped and outlined on its own: its meshes cover each other where their own vertices round to the same point. So is
   * a wall or a roof, whose creases are drawn from the piece itself (`oblique-creases.ts`, `roof-plan.ts`).
   */
  piecesOf(mesh: MeshData, { below, above }: ProjectionBandDepths): ProjectionBandPiece[] {
    const single = this.meshesOf.get(elementOf(mesh)) === 1 && !isWallType(mesh.ifcType) && !isRoofType(mesh.ifcType);
    const { body, offset } = single ? this.clipped.place(mesh) : { body: alone(mesh), offset: NOT_MOVED };
    const met = this.pieces.get(body);
    let pieces: ProjectionBandPiece[];
    if (met && met.below === below && met.above === above && (met.shares ??= this.sharesPieces(met))) {
      pieces = met.of.map(({ mesh: piece, band }) => {
        const own = piece === body.mesh ? mesh : movedPiece(piece, offset, mesh);
        const at = this.placed.get(piece);
        if (at) this.placed.set(own, { body: at.body, offset, vertices: { body: body.mesh, copy: mesh } });
        return { mesh: own, band };
      });
    } else {
      pieces = projectionBandPieces(mesh, this.plane, below, above);
      // An element drawn whole in one band is any copy of it, at any depth (`outlineOf`).
      const whole = single && pieces.length === 1 && pieces[0].mesh === mesh;
      if (!whole) for (const { mesh: piece } of pieces) this.placed.set(piece, { body: alone(piece), offset: NOT_MOVED, vertices: { body: mesh, copy: mesh } });
      if (single && !met) this.pieces.set(body, { of: pieces, below, above });
    }
    this.under.set(mesh, { mesh: pieces.find((piece) => piece.band === 'visible')?.mesh ?? null, below });
    return pieces;
  }

  /**
   * Whether every end of the outlines of a body's pieces is one of its vertices, so that a copy's lines end at its own
   * (`vertexOfEnds`). A cut through a slope ends where the cut and an edge meet, which each copy rounds for itself; a
   * piece without an outline is drawn by its own silhouette.
   */
  private sharesPieces({ of }: ClippedBody): boolean {
    return of.every(({ mesh }) => {
      const placed = this.placed.get(mesh);
      if (!placed) return true; // drawn whole
      const outline = this.outlines.get(placed.body);
      return !!outline && !this.sharedOf(placed, outline).ends.includes(-1);
    });
  }

  /** The part of `mesh` from the cut to `depth` behind it: the piece `piecesOf` clipped, when it clipped it so far. */
  occluderOf(mesh: MeshData, depth: number): MeshData | null {
    const under = this.under.get(mesh);
    return under?.below === depth ? under.mesh : clipMeshToProjectionWindow(mesh, this.plane, 0, depth);
  }

  /** The outline of `mesh`, null when the provider has none for its body: the silhouette draws it. */
  outlineOf(mesh: MeshData): PlacedOutline | null {
    const placed = this.placed.get(mesh) ?? this.placeWhole(mesh);
    let outline = this.outlines.get(placed.body);
    if (outline === undefined) {
      outline = this.provider(mesh, this.plane.axis, this.plane.flipped);
      if (outline && outline.contours.length === 0) outline = null;
      this.outlines.set(placed.body, outline);
    }
    return outline && { placed, outline };
  }

  private placeWhole(mesh: MeshData): PlacedPiece {
    const placed = this.bodies.place(mesh);
    return { ...placed, vertices: { body: placed.body.mesh, copy: mesh } };
  }

  private sharedOf({ body, vertices }: PlacedPiece, outline: MeshOutline2D): BodyOutline {
    let shared = this.shared.get(body);
    if (!shared) {
      const segments = outlineSegments(outline);
      shared = { source: { mesh: body.mesh, plane: this.plane }, segments, depths: [], simple: [], ends: vertexOfEnds(segments, vertices.body, this.plane) };
      this.shared.set(body, shared);
    }
    return shared;
  }

  /** The projection lines of an outline from `outlineOf`, each with the depth of the element's own surface. */
  lines(
    { placed, outline }: PlacedOutline, meta: { entityId: number; ifcType: string; modelIndex: number },
    depths: ProjectionBandDepths, mesh: MeshData, band?: 'visible' | 'overhead',
  ): DrawingLine[] {
    const { plane } = this;
    const { body, offset, vertices } = placed;
    if (body.mesh === mesh) return outlineLinesWithDepth(outline, meta, plane, depths, mesh, band);
    const [axisMin, axisMax] = axisRange(mesh, plane.axis);
    const drawn = outlineBand(axisMin, axisMax, plane, depths, band);
    if (drawn === null) return [];
    const of = this.sharedOf(placed, outline);
    const from = projectPointForPlane(NOT_MOVED, plane), to = projectPointForPlane(offset, plane);
    const du = to.x - from.x, dv = to.y - from.y;
    const deeper = signedDepth(NOT_MOVED, plane) - signedDepth(offset, plane);
    const at = (end: Point2D, vertex: number): Point2D => (vertex >= 0 ? outlinedVertex(vertices.copy, vertex, plane) : { x: Math.fround(end.x + du), y: Math.fround(end.y + dv) });
    return of.segments.map(({ start, end }, i) => new CopiedLine(
      of, i, deeper, { start: at(start, of.ends[i * 2]), end: at(end, of.ends[i * 2 + 1]) },
      drawn.visibility, drawn.depth, meta.entityId, meta.ifcType, meta.modelIndex,
    ));
  }
}

const elementOf = (mesh: MeshData): EntityKey => makeEntityKey(mesh.modelIndex ?? 0, mesh.expressId);

/** A body no other mesh is a copy of. */
const alone = (mesh: MeshData): RepeatedBody => ({ mesh, tolerance: 0 });

/** Vertex `i` of `mesh` as the Rust outline reads and returns it: in f32 world coordinates. */
function outlinedVertex({ positions, origin }: MeshData, i: number, plane: SectionPlaneConfig): Point2D {
  const o = origin ?? [0, 0, 0];
  return projectPointForPlane({ x: Math.fround(positions[i * 3] + o[0]), y: Math.fround(positions[i * 3 + 1] + o[1]), z: Math.fround(positions[i * 3 + 2] + o[2]) }, plane);
}

/**
 * The vertex of `mesh` each end of `segments` is (two per segment), -1 for an end where edges cross instead. A copy's
 * line ends at its own vertex, to the last bit where the outline of the copy itself would put it, not at the body's
 * moved: an element's other meshes are outlined from vertices at the very same points, and lines that cover each other
 * there are told by 1e-7 (`removeCoveredOverhead`).
 */
function vertexOfEnds(segments: readonly Line2D[], mesh: MeshData, plane: SectionPlaneConfig): Int32Array {
  const key = (p: Point2D) => `${p.x},${p.y}`;
  const vertices = new Map<string, number>();
  for (let i = mesh.positions.length / 3 - 1; i >= 0; i--) vertices.set(key(outlinedVertex(mesh, i, plane)), i);
  return Int32Array.from(segments.flatMap(({ start, end }) => [vertices.get(key(start)) ?? -1, vertices.get(key(end)) ?? -1]));
}

/** `piece` of a body's first mesh, moved by `offset`: a piece of its copy `mesh`. */
function movedPiece(piece: MeshData, offset: Vec3, mesh: MeshData): MeshData {
  const [x, y, z] = piece.origin ?? [0, 0, 0];
  return { ...piece, expressId: mesh.expressId, ifcType: mesh.ifcType, modelIndex: mesh.modelIndex, origin: [x + offset.x, y + offset.y, z + offset.z] };
}

/** `outlineToProjectionLines`, remembering `mesh` for each line so `refineOutlineDepths` can give it the depth of the element's own surface. */
export function outlineLinesWithDepth(
  outline: MeshOutline2D, meta: { entityId: number; ifcType: string; modelIndex: number }, plane: SectionPlaneConfig,
  depths: ProjectionBandDepths, mesh: MeshData, band?: 'visible' | 'overhead',
): DrawingLine[] {
  return withOwnSurfaceDepth(outlineToProjectionLines(outline, meta, plane, depths, band), plane, mesh);
}

/** `mesh`'s extent along `axis` as the Rust outline reads it: over the triangles' vertices, in f32 world coordinates. */
function axisRange({ positions, indices, origin }: MeshData, axis: SectionPlaneConfig['axis']): [number, number] {
  const k = axis === 'x' ? 0 : axis === 'y' ? 1 : 2;
  const o = origin?.[k] ?? 0;
  let min = Infinity, max = -Infinity;
  for (const i of indices) {
    const c = Math.fround(positions[i * 3 + k] + o);
    if (c < min) min = c;
    if (c > max) max = c;
  }
  return [min, max];
}
