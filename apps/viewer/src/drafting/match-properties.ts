/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * MATCHPROP (#982): what one drafted entity takes of another's look. Pure: `matchEntity` returns the target as it becomes, nothing is
 * written here. The parts a person may choose to copy are `MATCH_PARTS`; each one acts only on a target whose kind has it (a pen
 * on a drafted line, a text style on a text, a dimension style on a dimension, a pattern on a hatch), so asking for a hatch
 * pattern from a text is a no-op on the text, not an error.
 *
 * It never changes geometry (a hatch's loops, a line's ends, where a text sits), the words a text shows, or what a tag refers to
 * (`tagOf`, `labelOf`, `atype`, the tag's own field).
 */

import { DIM_OVERRIDES, PEN_OVERRIDES, TEXT_OVERRIDES, entityPen, overrideKey } from './styles';
import { isGeometry, type DraftEntity, type DraftLayer, type DraftParamValue, type EntityShape } from './types';

export const MATCH_PARTS = ['layer', 'pen', 'text', 'dimension', 'hatch', 'leader', 'frame'] as const;
export type MatchPart = (typeof MATCH_PARTS)[number];

export interface MatchEnv {
  layers: readonly DraftLayer[];
  lineTypes?: Parameters<typeof entityPen>[2];
}

type Family = 'geometry' | 'text' | 'dimension' | 'hatch' | null;

/** The group of kinds that share a look: a text-like annotation, a dimension, a hatch, a drafted line. */
function familyOf(shape: EntityShape): Family {
  if (isGeometry(shape)) return 'geometry';
  if (shape.type === 'text' || shape.type === 'leader' || shape.type === 'level' || shape.type === 'axis') return 'text';
  if (shape.type === 'dimension' || shape.type === 'radial' || shape.type === 'angular') return 'dimension';
  if (shape.type === 'hatch') return 'hatch';
  return null;
}

type Params = Record<string, DraftParamValue>;

/** `params[key]` as `from` has it: copied, or removed when `from` has none (the target takes the source's "by style"). */
function copyParam(params: Params, from: Params, key: string): void {
  const v = from[key];
  if (v === undefined) delete params[key];
  else params[key] = v;
}

/** A shape with `key` set to `value`, or without it when `value` is undefined. */
function withField(shape: EntityShape, key: string, value: unknown): EntityShape {
  const next: Record<string, unknown> = { ...shape };
  if (value === undefined) delete next[key];
  else next[key] = value;
  return next as unknown as EntityShape;
}

const read = (shape: EntityShape, key: string): unknown => (shape as unknown as Record<string, unknown>)[key];

/** The target as it becomes with `parts` of the source's look; the same object when nothing changes. */
export function matchEntity(source: DraftEntity, target: DraftEntity, parts: ReadonlySet<MatchPart>, env: MatchEnv): DraftEntity {
  if (source.id === target.id) return target;
  const from = familyOf(source.shape);
  const to = familyOf(target.shape);
  let layerId = target.layerId;
  let shape = target.shape;
  const params: Params = { ...target.params };

  if (parts.has('layer')) layerId = source.layerId;

  if (parts.has('pen') && from === 'geometry' && to === 'geometry') {
    if (parts.has('layer') || source.layerId === target.layerId) {
      for (const f of PEN_OVERRIDES) copyParam(params, source.params, overrideKey(f));
    } else {
      // Another layer stays: the source's pen, as drawn, becomes the target's own.
      const pen = entityPen(env.layers.find((l) => l.id === source.layerId), source.params, env.lineTypes);
      params[overrideKey('color')] = pen.color;
      params[overrideKey('lineWeight')] = pen.width;
      params[overrideKey('lineType')] = pen.lineType;
    }
  }

  if (parts.has('text') && from === 'text' && to === 'text') {
    copyParam(params, source.params, 'textStyle');
    for (const f of TEXT_OVERRIDES) copyParam(params, source.params, overrideKey(f));
    shape = withField(shape, 'height', read(source.shape, 'height'));
  }

  if (parts.has('dimension') && from === 'dimension' && to === 'dimension') {
    copyParam(params, source.params, 'dimStyle');
    for (const f of DIM_OVERRIDES) copyParam(params, source.params, overrideKey(f));
    shape = withField(shape, 'height', read(source.shape, 'height'));
  }

  if (parts.has('hatch') && source.shape.type === 'hatch' && shape.type === 'hatch') {
    shape = { ...shape, pattern: source.shape.pattern, scale: source.shape.scale, angle: source.shape.angle };
    // The colour, and the opacity (a solid hatch is see-through unless it is an opaque masking fill).
    for (const key of ['color', 'opaque', 'fill'] as const) shape = withField(shape, key, source.shape[key]);
  }

  if (parts.has('leader') && (source.shape.type === 'leader' || source.shape.type === 'text')) {
    const takes = shape.type === 'leader' || (shape.type === 'text' && shape.leader !== undefined);
    if (takes) shape = withField(shape, 'leaderEnd', read(source.shape, 'leaderEnd'));
  }

  if (parts.has('frame') && source.shape.type === 'text' && shape.type === 'text') {
    shape = withField(shape, 'frame', source.shape.frame);
  }

  const same = layerId === target.layerId && (shape === target.shape || JSON.stringify(shape) === JSON.stringify(target.shape)) && JSON.stringify(params) === JSON.stringify(target.params);
  return same ? target : { ...target, layerId, shape, params };
}

/** The targets that change when they take `parts` of the source's look, by id. */
export function matchTargets(source: DraftEntity, targets: readonly DraftEntity[], parts: ReadonlySet<MatchPart>, env: MatchEnv): Map<string, DraftEntity> {
  const changed = new Map<string, DraftEntity>();
  for (const t of targets) {
    const next = matchEntity(source, t, parts, env);
    if (next !== t) changed.set(t.id, next);
  }
  return changed;
}

// What the person chose to copy lasts for the session: MATCHPROP again starts from it.
const chosen = new Set<MatchPart>(MATCH_PARTS);

export const matchParts = (): ReadonlySet<MatchPart> => chosen;

/** Turns one part on or off for the session; returns whether it is on now. */
export function toggleMatchPart(part: MatchPart): boolean {
  if (chosen.has(part)) chosen.delete(part);
  else chosen.add(part);
  return chosen.has(part);
}

export function resetMatchParts(): void {
  for (const p of MATCH_PARTS) chosen.add(p);
}
