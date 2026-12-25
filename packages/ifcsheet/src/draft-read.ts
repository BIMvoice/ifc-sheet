/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Validating drafted entities and layers read from a project file. A
 * malformed entry fails with its path, like the rest of `project-file.ts`.
 */

import { TEXT_FRAMES, asLeaderEnd, asTextAlign, asTextFrame, type AnnotationShape, type DraftEntity, type DraftLayer, type LevelRef, type DraftParamValue, type DraftShape, type EntityShape, type Pt } from './draft-types.js';
import { storedAlign } from './text-align.js';

type Json = Record<string, unknown>;
const isObject = (v: unknown): v is Json => typeof v === 'object' && v !== null && !Array.isArray(v);
const isNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isString = (v: unknown): v is string => typeof v === 'string';

function fail(path: string, message: string): never {
  throw new Error(`Not a project file: ${path} ${message}`);
}

function readPt(v: unknown, path: string): Pt {
  if (!isObject(v) || !isNumber(v.x) || !isNumber(v.y)) fail(path, 'must be a point { x, y }');
  return { x: v.x, y: v.y };
}

function readHeight(v: Json, path: string): number {
  if (!isNumber(v.height) || v.height <= 0) fail(`${path}.height`, 'must be a positive text height');
  return v.height;
}

function readLevelRef(v: unknown, path: string): LevelRef {
  if (!isObject(v)) fail(path, 'must be a level reference { at, storey? }');
  if (v.storey !== undefined && !isString(v.storey)) fail(`${path}.storey`, 'must be a string');
  return { at: readPt(v.at, `${path}.at`), ...(isString(v.storey) ? { storey: v.storey } : {}) };
}

/** A leader's end (#842): absent is the arrow, and so is `arrow`, which is never stored; anything else not one of the ends fails. */
function readLeaderEnd(v: Json, path: string): { leaderEnd?: 'dot' | 'none' } {
  if (v.leaderEnd === undefined) return {};
  const end = asLeaderEnd(v.leaderEnd);
  if (!end) fail(`${path}.leaderEnd`, 'must be arrow, dot or none');
  return end === 'arrow' ? {} : { leaderEnd: end };
}

/** A text's wrapping width (#978): absent, none; anything but a positive number fails. */
function readWidth(v: Json, path: string): { width?: number } {
  if (v.width === undefined) return {};
  if (!isNumber(v.width) || v.width <= 0) fail(`${path}.width`, 'must be a positive width');
  return { width: v.width };
}

function readAnnotation(v: Json, path: string): AnnotationShape | null {
  const pt = (key: string) => readPt(v[key], `${path}.${key}`);
  switch (v.type) {
    case 'text':
      if (!isString(v.text)) fail(`${path}.text`, 'must be a string');
      {
      const frame = asTextFrame(v.frame);
      if (v.frame !== undefined && !frame) fail(`${path}.frame`, `must be ${TEXT_FRAMES.slice(0, -1).join(', ')} or ${TEXT_FRAMES[TEXT_FRAMES.length - 1]}`);
      return { type: 'text', p: pt('p'), text: v.text, height: readHeight(v, path), rotation: isNumber(v.rotation) ? v.rotation : 0, ...(frame ? { frame } : {}), ...(isObject(v.leader) ? { leader: readPt(v.leader, `${path}.leader`) } : {}), ...readLeaderEnd(v, path), ...storedAlign(asTextAlign(v.align)), ...readWidth(v, path), ...(v.mask === true ? { mask: true as const } : {}) };
    }
    case 'leader':
      if (!Array.isArray(v.pts) || v.pts.length < 2 || !isString(v.text)) fail(path, 'must be a leader { pts, text }');
      return { type: 'leader', pts: v.pts.map((p, i) => readPt(p, `${path}.pts/${i}`)), text: v.text, height: readHeight(v, path), ...readLeaderEnd(v, path) };
    case 'dimension':
      return {
        type: 'dimension', variant: v.variant === 'linear' ? 'linear' : 'aligned', a: pt('a'), b: pt('b'), at: pt('at'),
        height: readHeight(v, path), ...(isString(v.text) ? { text: v.text } : {}),
        ...(isObject(v.textAt) ? { textAt: readPt(v.textAt, `${path}.textAt`) } : {}),
        ...(v.upright === true && isObject(v.textAt) ? { upright: true as const } : {}), ...(v.mask === true ? { mask: true as const } : {}),
      };
    case 'radial':
      if (!isNumber(v.r) || v.r <= 0) fail(`${path}.r`, 'must be a positive radius');
      return { type: 'radial', c: pt('c'), r: v.r, at: pt('at'), diameter: v.diameter === true, height: readHeight(v, path) };
    case 'angular':
      return { type: 'angular', c: pt('c'), a: pt('a'), b: pt('b'), at: pt('at'), height: readHeight(v, path) };
    case 'level':
      if (!isNumber(v.value)) fail(`${path}.value`, 'must be a number');
      return { type: 'level', p: pt('p'), value: v.value, height: readHeight(v, path), ...(v.ref === undefined ? {} : { ref: readLevelRef(v.ref, `${path}.ref`) }), ...(v.showName === true ? { showName: true as const } : {}), ...(isNumber(v.parapet) ? { parapet: v.parapet } : {}) };
    case 'axis':
      if (!isString(v.label)) fail(`${path}.label`, 'must be a string');
      return {
        type: 'axis', a: pt('a'), b: pt('b'), label: v.label, bubble: v.bubble === 'square' ? 'square' : 'circle',
        ends: v.ends === 'start' || v.ends === 'end' || v.ends === 'none' ? v.ends : 'both',
        size: isNumber(v.size) && v.size > 0 ? v.size : 1, height: readHeight(v, path),
        lineType: v.lineType === 'continuous' || v.lineType === 'dashed' || v.lineType === 'dotted' ? v.lineType : 'dashdot',
      };
    case 'symbol':
      if (!isString(v.symbolId) || !v.symbolId) fail(`${path}.symbolId`, 'must be a symbol id');
      if (!isNumber(v.scale) || v.scale <= 0) fail(`${path}.scale`, 'must be a positive scale');
      return { type: 'symbol', symbolId: v.symbolId, p: pt('p'), scale: v.scale, rotation: isNumber(v.rotation) ? v.rotation : 0, ...(v.followsNorth === true ? { followsNorth: true as const } : {}) };
    case 'hatch': {
      if (!Array.isArray(v.loops) || v.loops.length === 0 || !isString(v.pattern)) fail(path, 'must be a hatch { loops, pattern }');
      const loops = v.loops.map((loop, i) => {
        if (!Array.isArray(loop) || loop.length < 3) fail(`${path}.loops/${i}`, 'must hold at least 3 points');
        return loop.map((p, j) => readPt(p, `${path}.loops/${i}/${j}`));
      });
      return {
        type: 'hatch', loops, pattern: v.pattern, scale: isNumber(v.scale) && v.scale > 0 ? v.scale : 1, angle: isNumber(v.angle) ? v.angle : 0,
        ...(isString(v.color) ? { color: v.color } : {}),
        ...(v.opaque === true ? { opaque: true as const } : {}),
        ...(isString(v.fill) && /^#[0-9a-f]{6}$/i.test(v.fill) ? { fill: v.fill } : {}),
      };
    }
    default:
      return null;
  }
}

export function readShape(v: unknown, path: string): EntityShape {
  if (!isObject(v)) fail(path, 'must be a shape');
  const annotation = readAnnotation(v, path);
  if (annotation) return annotation;
  return readGeometry(v, path);
}

function readGeometry(v: Json, path: string): DraftShape {
  switch (v.type) {
    case 'line':
      return { type: 'line', a: readPt(v.a, `${path}.a`), b: readPt(v.b, `${path}.b`) };
    case 'polyline': {
      if (!Array.isArray(v.pts) || v.pts.length < 2) fail(`${path}.pts`, 'must hold at least 2 points');
      return { type: 'polyline', pts: v.pts.map((p, i) => readPt(p, `${path}.pts/${i}`)), closed: v.closed === true };
    }
    case 'circle':
      if (!isNumber(v.r) || v.r <= 0) fail(`${path}.r`, 'must be a positive radius');
      return { type: 'circle', c: readPt(v.c, `${path}.c`), r: v.r };
    case 'arc':
      if (!isNumber(v.r) || v.r <= 0 || !isNumber(v.start) || !isNumber(v.end)) fail(path, 'must be an arc { c, r, start, end }');
      return { type: 'arc', c: readPt(v.c, `${path}.c`), r: v.r, start: v.start, end: v.end };
    default:
      return fail(`${path}.type`, 'must be a drafting or annotation shape type');
  }
}

function readParams(v: unknown): Record<string, DraftParamValue> {
  if (!isObject(v)) return {};
  const params: Record<string, DraftParamValue> = {};
  for (const [key, value] of Object.entries(v)) {
    if (typeof value === 'string' || typeof value === 'boolean' || isNumber(value)) params[key] = value;
  }
  return params;
}

export function readDraft(v: unknown, path: string): DraftEntity {
  if (!isObject(v) || !isString(v.id) || !isString(v.viewId)) fail(path, 'must have a string id and viewId');
  return {
    id: v.id,
    viewId: v.viewId,
    layerId: isString(v.layerId) ? v.layerId : '0',
    shape: readShape(v.shape, `${path}.shape`),
    params: readParams(v.params),
  };
}

export function readDraftLayer(v: unknown, path: string): DraftLayer {
  if (!isObject(v) || !isString(v.id) || !isString(v.name)) fail(path, 'must be a layer { id, name }');
  return {
    id: v.id,
    name: v.name,
    color: isString(v.color) ? v.color : '#18181b',
    visible: v.visible !== false,
    locked: v.locked === true,
    ...(typeof v.lineWeight === 'number' && v.lineWeight > 0 ? { lineWeight: v.lineWeight } : {}),
    ...(isString(v.lineType) && v.lineType !== 'continuous' && v.lineType !== '' ? { lineType: v.lineType } : {}),
    ...(v.print === false ? { print: false } : {}),
    ...(isString(v.group) ? { group: v.group } : {}),
    ...(isNumber(v.order) && Number.isInteger(v.order) && v.order !== 0 ? { order: v.order } : {}),
  };
}
