/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The section references ("1 / A-301") of a crowded plan stand where they stood before their spots were sorted once per text
 * height and a box in the way of an earlier spot was asked first. The search as it was is copied below; both place the
 * references of the same plans, and every reference must come out the same, to the bit.
 */

import { describe, expect, it } from 'vitest';
import { tableMeasure, textBoxIn } from '../dimall/measure.js';
import type { ProjectSheet, ProjectView, SheetViewport } from '../document.js';
import type { DraftEntity, Pt } from '../draft-types.js';
import { anchorFor, boxesOverlap, boxOfPoints, centreOf, halfAlong, type CrossRefBox } from './boxes.js';
import { referenceLabel, viewReference } from './reference.js';
import { markHeadReach, placementOf, SECTION_LINK, SECTION_REFERENCE, sectionLink, sectionNormal, symbolParts, withoutSectionLink } from './section-geometry.js';
import { sectionReferenceDrafts, XREF, type SectionReferenceOptions } from './section-marks.js';

/** `sectionReferenceDrafts` before this change, as it was. */
function sortedEachLetter(drafts: readonly DraftEntity[], views: readonly ProjectView[], sheets: readonly ProjectSheet[], options: SectionReferenceOptions): DraftEntity[] {
  const REF_TEXT_SHARE = 0.8, REF_MARGIN_SHARE = 0.4, REF_SLIDE_REACH = 14, REF_SLIDE_STEP = 0.5;
  const namedSection = (d: DraftEntity): string | null => {
    const id = sectionLink(d);
    return id && d.shape.type === 'text' && views.find((v) => v.id === id)?.kind === 'section' ? id : null;
  };
  const { measure } = options;
  const viewIds = new Set(views.map((v) => v.id));
  const out: DraftEntity[] = [];
  const normals = new Map<string, Pt | null>();
  const factor = options.factor ?? 1;
  const taken: CrossRefBox[] = [...(options.obstacles ?? [])];
  let letterBoxes: (CrossRefBox | null)[] | null = null;
  for (const d of drafts) {
    const id = namedSection(d);
    const ref = id ? viewReference(id, viewIds, sheets) : null;
    if (!id || !ref || d.shape.type !== 'text') continue;
    if (!normals.has(id)) {
      const place = placementOf(symbolParts(drafts, id));
      normals.set(id, place ? sectionNormal(place.a, place.b, place.side) : null);
    }
    const n = normals.get(id);
    if (!n) continue;
    letterBoxes ??= drafts.map((o) => (o.shape.type === 'text' ? boxOfPoints(textBoxIn(measure, o.shape.p, o.shape.text, o.shape.height * factor, o.shape.rotation, undefined, o.shape.align)) : null));
    const letter = d.shape;
    const label = referenceLabel(ref);
    const height = letter.height * REF_TEXT_SHARE;
    const letterBox = textBoxIn(measure, letter.p, letter.text, letter.height, letter.rotation, undefined, letter.align);
    const c0 = centreOf(letterBox);
    const reach = Math.max(halfAlong(letterBox, n), markHeadReach(options.markStyle ?? 'arrow', letter.height, halfAlong(letterBox, n))) + halfAlong(textBoxIn(measure, { x: 0, y: 0 }, label, height, 0), n) + height * 0.3;
    const home = anchorFor(measure, { x: c0.x + n.x * reach, y: c0.y + n.y * reach }, label, height, 0);
    const boxAt = (p: Pt): CrossRefBox => boxOfPoints(textBoxIn(measure, p, label, height * factor, 0));
    const margin = REF_MARGIN_SHARE * height * factor;
    const step = REF_SLIDE_STEP * height * factor;
    const along = { x: -n.y, y: n.x };
    const spots: { p: Pt; cost: number }[] = [];
    for (let outward = 0; outward <= 3; outward++) {
      for (let k = -REF_SLIDE_REACH * 2; k <= REF_SLIDE_REACH * 2; k++) {
        const s = k * step, o = outward * step * 2;
        spots.push({ p: { x: home.x + along.x * s + n.x * o, y: home.y + along.y * s + n.y * o }, cost: Math.hypot(s, o) });
      }
    }
    const blocked = [...taken, ...letterBoxes.filter((b, i): b is CrossRefBox => b !== null && drafts[i] !== d)];
    const best = spots.sort((a, b) => a.cost - b.cost).find(({ p }) => {
      const box = boxAt(p);
      return blocked.every((t) => !boxesOverlap(box, t, margin));
    });
    const p = best?.p ?? home;
    taken.push(boxAt(p));
    out.push({ ...d, id: `${d.id}${XREF}`, params: { ...withoutSectionLink(d.params), [SECTION_REFERENCE]: id }, shape: { type: 'text', p, text: label, height, rotation: 0 } });
  }
  return out;
}

/** A seeded generator (mulberry32): the same plans every run. */
function seeded(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const SECTIONS = 10;
const views: ProjectView[] = [
  { id: 'plan', kind: 'plan', name: 'Ground floor', createdAt: 0 } as ProjectView,
  ...Array.from({ length: SECTIONS }, (_, i) => ({ id: `sec-${i}`, kind: 'section', name: `Section ${i}`, createdAt: 0 }) as ProjectView),
];
const vp = (id: string, viewId: string): SheetViewport => ({ id, viewId, x: 100, y: 100, scale: 100, width: 0, height: 0, center: null });
const sheets: ProjectSheet[] = [
  { id: 's-101', number: 'A-101', name: 'Plan', createdAt: 0, viewports: [vp('p', 'plan')] },
  { id: 's-301', number: 'A-301', name: 'Sections', createdAt: 0, viewports: Array.from({ length: SECTIONS }, (_, i) => vp(`v${i}`, `sec-${i}`)) },
];

/**
 * A crowded plan: section symbols (a cut line, a stem and a letter at each end; two letter heights, so two steps), room names
 * among them, and door and window boxes heaped round the letters so most references must slide.
 */
function crowdedPlan(seed: number): { drafts: DraftEntity[]; obstacles: CrossRefBox[] } {
  const next = seeded(seed);
  const drafts: DraftEntity[] = [];
  const obstacles: CrossRefBox[] = [];
  const draft = (id: string, shape: DraftEntity['shape'], section?: string): DraftEntity =>
    ({ id, viewId: 'plan', layerId: '0', shape, params: section ? { [SECTION_LINK]: section } : {} });
  for (let i = 0; i < SECTIONS; i++) {
    const section = `sec-${i}`;
    const a = { x: next() * 30, y: next() * 20 };
    const turn = next() < 0.6 ? Math.floor(next() * 4) * (Math.PI / 2) : next() * Math.PI * 2;
    const d = { x: Math.cos(turn), y: Math.sin(turn) };
    const b = { x: a.x + d.x * (4 + next() * 10), y: a.y + d.y * (4 + next() * 10) };
    const side = { x: -d.y, y: d.x };
    const height = i % 2 === 0 ? 0.25 : 0.35;
    drafts.push(draft(`${section}:cut`, { type: 'line', a, b }, section));
    for (const [end, at] of [['a', a], ['b', b]] as const) {
      const stemEnd = { x: at.x + side.x, y: at.y + side.y };
      drafts.push(draft(`${section}:stem-${end}`, { type: 'line', a: at, b: stemEnd }, section));
      drafts.push(draft(`${section}:letter-${end}`, { type: 'text', p: { x: stemEnd.x + side.x * 0.3, y: stemEnd.y + side.y * 0.3 }, text: String.fromCharCode(65 + i), height, rotation: 0 }, section));
      for (let k = 0; k < 25; k++) {
        const x = stemEnd.x + (next() - 0.5) * 5, y = stemEnd.y + (next() - 0.5) * 5;
        obstacles.push({ x0: x, y0: y, x1: x + 0.1 + next() * 0.8, y1: y + 0.1 + next() * 0.4 });
      }
    }
  }
  for (let k = 0; k < 40; k++) drafts.push(draft(`room-${k}`, { type: 'text', p: { x: next() * 30, y: next() * 20 }, text: `Room ${k}`, height: 0.3, rotation: 0 }));
  return { drafts, obstacles };
}

describe('section references on a crowded plan', () => {
  it('stand where the search that sorted each letter\'s spots put them', () => {
    let moved = 0;
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const { drafts, obstacles } = crowdedPlan(seed);
      for (const markStyle of ['arrow', 'circle', 'flag'] as const) {
        for (const factor of [1, 2]) {
          const options: SectionReferenceOptions = { measure: tableMeasure, obstacles, factor, markStyle };
          const placed = sectionReferenceDrafts(drafts, views, sheets, options);
          expect(placed).toHaveLength(2 * SECTIONS);
          expect(placed, `plan ${seed}, ${markStyle} heads, factor ${factor}`).toEqual(sortedEachLetter(drafts, views, sheets, options));
          // The plans are crowded enough that references slide: the equality above covers the search, not only the first spot.
          const open = sectionReferenceDrafts(drafts, views, sheets, { ...options, obstacles: [] });
          moved += placed.filter((d, i) => JSON.stringify(d.shape) !== JSON.stringify(open[i]?.shape)).length;
        }
      }
    }
    expect(moved).toBeGreaterThan(0);
  });
});
