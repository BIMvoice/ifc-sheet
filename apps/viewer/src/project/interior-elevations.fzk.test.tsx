/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Interior elevations on a real model (AC20-FZK-Haus, meshed by the engine
 * the viewer loads), drawn the way an open view draws them
 * (`view-drawing-harness`): a rectangular room gives four elevations, each
 * cropped to its wall, with nothing from beyond the room in them; and the
 * facade elevations and sections draw exactly what they drew before interior
 * elevations existed.
 */

import { before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { Drawing2D } from '@ifc-lite/drawing-2d';
import type { GeometryResult, MeshData } from '@ifc-lite/geometry';
import { closedEnds, meshFile, viewDrawing } from '@/test/view-drawing-harness';
import { interiorElevationSheet, interiorElevationViews, type InteriorElevationView } from './interior-elevations';
import { roomGeometry } from './interior-room';
import type { ElevationDirection, ProjectView } from './types';

const FZK = new URL('../../src/test/__fixtures__/AC20-FZK-Haus.ifc', import.meta.url);
/** Two rectangular ground floor rooms side by side: Buero (2) and Bad (3); Bad's door opens to the hall through the same wall as Buero's. */
const BUERO = 21640;
const BAD = 21283;
const BAD_DOOR = 19199;
const BUERO_DOOR = 19504;

let geometry: GeometryResult | null = null;
before(async () => { geometry = await meshFile(FZK); });

type Box = { min: number[]; max: number[] };
function boxOf(meshes: readonly MeshData[], id: number): Box {
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (const m of meshes) {
    if (m.expressId !== id) continue;
    for (let i = 0; i < m.positions.length; i++) {
      const v = m.positions[i] + (m.origin?.[i % 3] ?? 0);
      min[i % 3] = Math.min(min[i % 3], v);
      max[i % 3] = Math.max(max[i % 3], v);
    }
  }
  return { min, max };
}

const entities = (d: Drawing2D | null) => new Set((d?.lines ?? []).map((l) => l.entityId));

function viewsOf(g: GeometryResult, id: number): InteriorElevationView[] {
  const room = roomGeometry(g.meshes, id);
  assert.ok(room, `room ${id} has a footprint`);
  return interiorElevationViews({ guid: `G-${id}`, label: String(id), ...room });
}

const asView = (v: InteriorElevationView): Extract<ProjectView, { kind: 'elevation' }> => ({ ...v, createdAt: 0 });

describe('interior elevations of an FZK-Haus room', () => {
  for (const id of [BUERO, BAD]) {
    it(`room ${id}: four elevations, each as wide as its wall and as high as the room`, (t) => {
      if (!geometry) { t.skip('needs the wasm runtime (pnpm build:wasm:fetch)'); return; }
      const views = viewsOf(geometry, id);
      // The oracle is the space's own box: the room is a rectangle on the axes, so its walls are as long as the box is wide or deep.
      const box = boxOf(geometry.meshes, id);
      const across = { north: box.max[0] - box.min[0], south: box.max[0] - box.min[0], east: box.max[2] - box.min[2], west: box.max[2] - box.min[2] };
      assert.deepEqual(views.map((v) => v.direction).sort(), ['east', 'north', 'south', 'west']);
      for (const v of views) {
        const { crop } = v.interior;
        assert.ok(Math.abs(crop.max.x - crop.min.x - across[v.direction]) < 0.01, `${v.name}: crop ${crop.max.x - crop.min.x} vs wall ${across[v.direction]}`);
        assert.ok(Math.abs(crop.min.y - box.min[1]) < 0.01 && Math.abs(crop.max.y - box.max[1]) < 0.01, `${v.name}: floor to top`);
      }
    });
  }

  it('each drawing is cropped to its wall and shows nothing from beyond the room', async (t) => {
    if (!geometry) { t.skip('needs the wasm runtime (pnpm build:wasm:fetch)'); return; }
    const g = geometry;
    const room = boxOf(g.meshes, BUERO);
    const reach = 0.3 + 0.01; // INTERIOR_ELEVATION_DEFAULTS.beyond, and a centimetre
    const drawn = new Set<number>();
    for (const v of viewsOf(g, BUERO)) {
      const d = await viewDrawing(asView(v), g);
      assert.ok(d && d.lines.length > 0, `${v.name} draws`);
      const { crop } = v.interior;
      // The drawing is its wall, floor to top, and the side walls cut at either end: no wider than a wall's thickness past each end.
      const b = d.bounds;
      assert.deepEqual([b.min.y, b.max.y], [crop.min.y, crop.max.y], `${v.name}: floor to top`);
      assert.ok(b.min.x <= crop.min.x && b.min.x > crop.min.x - 0.5 && b.max.x >= crop.max.x && b.max.x < crop.max.x + 0.5, `${v.name}: ${b.min.x}..${b.max.x} for a wall ${crop.min.x}..${crop.max.x}`);
      for (const l of d.lines) {
        for (const p of [l.line.start, l.line.end]) {
          assert.ok(p.x >= b.min.x - 1e-9 && p.x <= b.max.x + 1e-9 && p.y >= b.min.y - 1e-9 && p.y <= b.max.y + 1e-9, `${v.name}: a line leaves the drawing`);
        }
      }
      for (const e of entities(d)) {
        drawn.add(e);
        const b = boxOf(g.meshes, e);
        const meets = b.max[0] >= room.min[0] - reach && b.min[0] <= room.max[0] + reach && b.max[2] >= room.min[2] - reach && b.min[2] <= room.max[2] + reach;
        assert.ok(meets, `${v.name}: #${e} (${g.meshes.find((m) => m.expressId === e)?.ifcType}) stands beyond the room`);
      }
    }
    // The hall wall carries both rooms' doors: Buero's is drawn, the bathroom's next to it is not.
    assert.ok(drawn.has(BUERO_DOOR), 'the room\'s own door is drawn');
    assert.ok(!drawn.has(BAD_DOOR), 'the neighbouring room\'s door is not');
  });

  for (const id of [BUERO, BAD]) {
    it(`room ${id}: every elevation is closed at both ends by the side walls, cut`, async (t) => {
      if (!geometry) { t.skip('needs the wasm runtime (pnpm build:wasm:fetch)'); return; }
      for (const v of viewsOf(geometry, id)) {
        const d = await viewDrawing(asView(v), geometry);
        assert.ok(d, `${v.name} draws`);
        assert.deepEqual(closedEnds(d, v.interior.crop), { left: true, right: true }, `${v.name} is closed at both ends`);
      }
    });
  }

  it('hangs all of a room\'s elevations on one sheet', (t) => {
    if (!geometry) { t.skip('needs the wasm runtime (pnpm build:wasm:fetch)'); return; }
    const views = viewsOf(geometry, BUERO);
    // Its own series, after the room sheets already made (PR #120 review): not next to the facade elevations.
    const sheet = interiorElevationSheet('2 Buero', views, [{ number: 'A-201' }, { number: 'A-202' }, { number: 'A-401' }]);
    assert.deepEqual(sheet.viewports?.map((vp) => vp.viewId), views.map((v) => v.id));
    assert.equal(sheet.number, 'A-402');
    assert.equal(sheet.name, '2 Buero – Interior elevations');
    assert.deepEqual(new Set(sheet.viewports?.map((vp) => vp.scale)), new Set([50]));
  });
});

/**
 * Facade elevations and sections draw what they drew before: fingerprints of
 * their drawings recorded on main (b023c90) with this harness, before any
 * source change for interior elevations.
 */
describe('facade elevations and sections are unchanged', () => {
  function fingerprint(d: Drawing2D | null): string {
    if (!d) return 'null';
    let h = 0;
    const mix = (n: number) => { h = (Math.imul(h, 31) + Math.round(n * 1000)) | 0; };
    for (const l of d.lines) { mix(l.line.start.x); mix(l.line.start.y); mix(l.line.end.x); mix(l.line.end.y); mix(l.entityId); }
    for (const p of [...d.cutPolygons, ...(d.projectionPolygons ?? [])]) for (const q of p.polygon.outer) { mix(q.x); mix(q.y); }
    return `${d.lines.length}/${d.cutPolygons.length}/${d.projectionPolygons?.length ?? 0}/${h}`;
  }
  const ON_MAIN: Record<string, string> = {
    // north, east and west re-recorded for #218: a facade elevation with no plane of its own now stands outside the bounds (it stood 5 cm inside and cut the wall that reaches them).
    // All eight re-recorded for #648: the ground line stops 0.2 m past the building. With GROUND_OVERHANG_M at 1e9 the previous values still pass, so clipping is the only difference.
    // All eleven re-recorded for #557 (outline-depth.ts): an outline line takes the depth of its element's own surface, so the
    // 42 rafters under the roof slab are hidden on north and south and the inner corners of walls behind a mitred corner on
    // all four; a face seen edge-on no longer fills a column of the depth raster, and a point on the raster's far edge reads
    // the last pixel that can be filled. Before: north 200, south 246, east 390, west 527, north-deep 206, south-deep 266,
    // east-deep 398, west-deep 481, s1 609, s2 2044, s3 2050 lines.
    // north, south, the four deep views and s1 to s3 re-recorded for #831 (hidden-line.ts, outline-depth.ts, oblique-creases.ts). North,
    // north-deep and south-deep gain the roof's ridge drawn by its second slab too (3 lines, on the first slab's ridge line); every
    // elevation's mitred wall corners end a few millimetres differently; s1 and s2 gain the inner corners of the mitred walls
    // (vertical lines at x 0.3 and 9.7); s3, a section at 45°, draws its windows' reveals and frames, the wall corners and the
    // rafters along their whole length, and the ridge. A pixel-rendered diff of s3 showed no line lost. Before: north
    // '172/0/0/-1749426442', south '215/0/0/-666273152', north-deep '159/0/0/467752256', south-deep '219/0/0/786163866',
    // east-deep '387/0/0/1745650701', west-deep '523/0/0/-1025810035', s1 '480/65/0/173761075', s2 '1033/32/0/29524349',
    // s3 '663/39/0/-1471255360'.
    // east, west, the two deep views of them, s1 and s2 re-recorded for #863 (`meshOutline2d` leaves out triangles thinner than
    // 0.01 mm in the view, as edge-on). Every line removed, checked against main by its end points and element: the roof's verge
    // faces seen edge-on (4 slivers 4.9 to 5.8 µm thick) split the gable line of 67828 (east, east-deep, s2) and 60012 (west,
    // west-deep) into 5 pieces, now 3 or 4 along the same 30° line; on west a 4.6 cm piece behind the end of beam 37582 is now
    // hidden, as the mirrored piece behind beam 40416 already was; the door jambs of wall 18698 (s1) had a vertex 10 µm off
    // their face (x 2.49249 for 2.4925) and drew as two pieces each, now one; s2's 16 window lines of 49831 move 10 µm. Before:
    // east '377/0/0/-1749710729', west '513/0/0/1135987581', east-deep '387/0/0/-418904377', west-deep '523/0/0/-924649453',
    // s1 '485/65/0/-1766524038', s2 '1040/32/0/-1068402662'.
    north: '175/0/0/-2139282718', south: '215/0/0/301686782', east: '375/0/0/2058604351', west: '512/0/0/1502031497',
    // The four deep views and s1 to s3 re-recorded for #749: a line behind the plane is left out where it lies inside a cut face, so
    // the pieces behind the walls and slabs a section or a deep view cuts are gone. The cut faces are the same. Before: north-deep
    // '161/0/0/-588991310', south-deep '221/0/0/2015243806', east-deep '389/0/0/2056835847', west-deep '525/0/0/779790265',
    // s1 '621/65/0/929328739', s2 '2062/32/0/1176559827', s3 '2071/39/0/707328083'.
    'north-deep': '162/0/0/1208306094', 'south-deep': '222/0/0/1411996842', 'east-deep': '385/0/0/-889555217', 'west-deep': '522/0/0/1507574851',
    // s1 and s3 re-recorded for #749: s1 stands on the roof's ridge and on the middle of two windows, s3 runs through the corner
    // the walls meet at. A vertex on the plane now counts on the side the section does not look at, so a part touching the
    // plane from behind is not cut and a face on the plane is cut once (s1 was '712/84/0/1814603118', s3 '1901/43/0/-787997569').
    // All eleven re-recorded for #768 (hidden-line.ts sampleVisibility): a covered edge is drawn where its own element shows at
    // its depth in a pixel beside it, so an edge on the outline of a surface in front of it is drawn whole. Another element's
    // surface at the same depth does not count. A pixel diff of the FZK set's sheets against main at 120 dpi: under 100 pixels
    // on the elevations, under 600 on the sections, short pieces of frames and eaves. Before (main): north 193, south 241, east 363, west 421,
    // north-deep 200, south-deep 258, east-deep 371, west-deep 371, s1 624, s2 2008, s3 1894 lines.
    // s3 re-recorded for #557 (curved outlines): the oblique section looks into the spiral stair, and its handrails, rails,
    // column and stringer now draw their long lines (s3 was '2039/39/0/670656729').
    // All eleven re-recorded for #812 (hidden-line.ts): the transition from hidden to visible is bisected, so the edge ends move by up
    // to half a sample. Line counts moved only for s2 (1913 to 1898) and s3 (2025 to 1997), cut faces unchanged. Before: north
    // '172/0/0/53495229', south '215/0/0/1673163390', east '377/0/0/353450951', west '513/0/0/338119489', north-deep '159/0/0/-10355214',
    // south-deep '219/0/0/1404858974', east-deep '387/0/0/-197624601', west-deep '523/0/0/-449604071', s1 '649/65/0/-1827319273',
    // s2 '1913/32/0/1672971738', s3 '2025/39/0/-2130442263'.
    // s1 to s3 re-recorded for #557: a section draws no hidden line unless it says showHidden (lines 649, 1898, 1997 before; the cut faces, 65/32/39, are the same).
    // north, south, north-deep, south-deep, s1 and s2 re-recorded for #557 (outline depth, slivers): a line just across a face-grid cell edge
    // from a thin face took the wrong depth, so rafter tails now end where the roof slab hides them (s2 gains 1 line; cut faces unchanged).
    // All eleven re-recorded when a view began to be cut from its meshes in the model's order (#1133). The segments, compared as sets by
    // element, category and end points: ten views draw exactly the same ones in another order. s3 draws the site's ground line (389, at
    // y -1) to +-6.65 m instead of +-5.96 m with its gaps in other places (3 pieces become 5): where it lies at the depth of another face,
    // which one hides it was decided by the order of the meshes, and is now the same on every load. Nothing doubled (the deep views
    // keep the one doubled segment each they had). Before: north '175/0/0/-2023011026', south '215/0/0/1427430510', east
    // '375/0/0/995772469', west '512/0/0/1581911469', north-deep '162/0/0/-1562013134', south-deep '222/0/0/285256314', east-deep
    // '385/0/0/-1279825275', west-deep '522/0/0/-1041441961', s1 '483/65/0/1669820890', s2 '1038/32/0/-1181551718', s3 '698/39/0/887074448'.
    // All eleven re-recorded when the meshes of one element began to be read in element order, by their geometry (`inElementOrder`).
    // Compared as sets by element, category, visibility and end points against main's sources, every line of all eleven is the same, in
    // another order, and so is every face but one: s1 cuts window 66459 through its middle, where two of its frame pieces touch the plane
    // and a face on the plane is cut once. Which piece gave it (x 0.095 to 0.125 m, or 0.125 to 0.155 m, 7 to 10 cm high) was decided by
    // the order the meshes came in, and is now decided by their geometry. Before: north '175/0/0/846989538', south '215/0/0/-94731038',
    // east '375/0/0/-471362465', west '512/0/0/481569337', north-deep '162/0/0/875176878', south-deep '222/0/0/2045296710', east-deep
    // '385/0/0/1955740687', west-deep '522/0/0/-1096616317', s1 '483/65/0/-1099435558', s2 '1038/32/0/-1922057646', s3 '700/39/0/1186341258'.
    s1: '483/65/0/-367317384', s2: '1038/32/0/1685715834', s3: '700/39/0/1961727770',
  };
  const s = Math.SQRT1_2;
  const OFFSETS: Record<ElevationDirection, number> = { north: -12, south: 1, west: -2, east: 14 };
  const VIEWS: Exclude<ProjectView, { kind: '3d' }>[] = [
    ...(['north', 'south', 'east', 'west'] as const).flatMap((direction): Exclude<ProjectView, { kind: '3d' }>[] => [
      { id: direction, name: direction, kind: 'elevation', direction, createdAt: 0 },
      { id: `${direction}-deep`, name: direction, kind: 'elevation', direction, createdAt: 0, viewDepth: 8, planeOffset: OFFSETS[direction] },
    ]),
    { id: 's1', name: 's1', kind: 'section', createdAt: 0, plane: { axis: 'front', offset: -5, flipped: false }, viewDepth: 5 },
    { id: 's2', name: 's2', kind: 'section', createdAt: 0, plane: { axis: 'side', offset: 6, flipped: true } },
    { id: 's3', name: 's3', kind: 'section', createdAt: 0, viewDepth: 6, plane: { axis: 'side', offset: 6, flipped: false, custom: { normal: [s, 0, s], distance: 0, pickedAt: [5, 1, -5], tangent: [s, 0, -s], bitangent: [0, 1, 0] } } },
  ];
  for (const view of VIEWS) {
    it(`${view.id} draws as on main`, async (t) => {
      if (!geometry) { t.skip('needs the wasm runtime (pnpm build:wasm:fetch)'); return; }
      assert.equal(fingerprint(await viewDrawing(view, geometry)), ON_MAIN[view.id]);
    });
  }
});
