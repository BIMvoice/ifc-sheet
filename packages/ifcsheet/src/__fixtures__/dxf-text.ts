/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import { encodeDxfCp1252 } from '@ifc-lite/drawing-2d';
import type { SheetGraphic } from '../sheet-graphic.js';
import { sheetGraphicToDxf, type SheetDxfOptions } from '../sheet-dxf.js';

/** Bytes as text, one character per byte (what Latin-1 gives), so a windows-1252 letter is compared by its byte, not by a decoder's idea of 0x80-0x9f. */
export const byteText = (bytes: Uint8Array): string => Array.from(bytes, (b) => String.fromCharCode(b)).join('');

/** A sheet's DXF as text, one character per byte (`byteText`), for a test to read. */
export const dxfText = (sheet: SheetGraphic, options?: SheetDxfOptions): string => byteText(sheetGraphicToDxf(sheet, options));

/** A value as it reads in `dxfText` when written as a TEXT: its windows-1252 bytes (the letters windows-1252 lacks are the writer's job to escape first). */
export const asWritten = (value: string): string => byteText(encodeDxfCp1252(value).bytes);

/** The layers that carry an entity in a DXF text, sorted (a layer in the table with nothing on it is not one). */
export function dxfLayers(dxf: string): string[] {
  const lines = dxf.split(/\r?\n/);
  const out = new Set<string>();
  const start = lines.findIndex((l, i) => l.trim() === 'ENTITIES' && lines[i - 1]?.trim() === '2');
  for (let i = start + 1; i + 1 < lines.length; i += 2) {
    if (lines[i].trim() !== '0') continue;
    if (lines[i + 1].trim() === 'ENDSEC') break;
    for (let j = i + 2; j + 1 < lines.length && lines[j].trim() !== '0'; j += 2) if (lines[j].trim() === '8') out.add(lines[j + 1]);
  }
  return [...out].sort();
}

/** A layer's line weight in the LAYER table, in hundredths of a millimetre (group code 370); undefined when the layer is not in the table. */
export function dxfLayerWeight(dxf: string, layer: string): number | undefined {
  const lines = dxf.split(/\r?\n/);
  for (let i = 0; i + 1 < lines.length; i += 2) {
    if (lines[i].trim() !== '0' || lines[i + 1].trim() !== 'LAYER') continue;
    let name = '';
    let weight: number | undefined;
    for (let j = i + 2; j + 1 < lines.length && lines[j].trim() !== '0'; j += 2) {
      if (lines[j].trim() === '2') name = lines[j + 1];
      if (lines[j].trim() === '370') weight = Number(lines[j + 1]);
    }
    if (name === layer) return weight;
  }
  return undefined;
}

type DxfEntity = { type: string; layer: string; closed: boolean; points: { x: number; y: number }[] };

/** The entities from `start` (a `0` line) to the section's or the block's end, with the block names of INSERTs and their places. */
function entitiesFrom(lines: readonly string[], start: number): (DxfEntity & { block?: string })[] {
  const out: (DxfEntity & { block?: string })[] = [];
  for (let i = start; i + 1 < lines.length; i += 2) {
    if (lines[i].trim() !== '0') continue;
    const type = lines[i + 1].trim();
    if (type === 'ENDSEC' || type === 'ENDBLK') break;
    const entity: DxfEntity & { block?: string } = { type, layer: '', closed: false, points: [] };
    let x: number | null = null;
    for (let j = i + 2; j + 1 < lines.length && lines[j].trim() !== '0'; j += 2) {
      const code = lines[j].trim();
      if (code === '8') entity.layer = lines[j + 1];
      if (code === '2' && type === 'INSERT') entity.block = lines[j + 1];
      if (code === '70' && type === 'LWPOLYLINE') entity.closed = (Number(lines[j + 1]) & 1) === 1;
      if (code === '10' || code === '11') x = Number(lines[j + 1]);
      if ((code === '20' || code === '21') && x !== null) {
        entity.points.push({ x, y: Number(lines[j + 1]) });
        x = null;
      }
    }
    out.push(entity);
  }
  return out;
}

/**
 * The entities of a DXF text in order: type, layer, whether a closed polyline, and points (group codes 10/20 and 11/21 paired as they come).
 * An INSERT is what it draws: its block's entities, moved to its place (a door's or window's symbol, DXF audit item 7).
 */
export function dxfEntities(dxf: string): DxfEntity[] {
  const lines = dxf.split(/\r?\n/);
  const blocks = new Map<string, (DxfEntity & { block?: string })[]>();
  for (let i = 0; i + 3 < lines.length; i += 2) {
    if (lines[i].trim() !== '0' || lines[i + 1].trim() !== 'BLOCK') continue;
    let name = '', j = i + 2;
    for (; j + 1 < lines.length && lines[j].trim() !== '0'; j += 2) if (lines[j].trim() === '2') name = lines[j + 1];
    blocks.set(name, entitiesFrom(lines, j));
  }
  const start = lines.findIndex((l, i) => l.trim() === 'ENTITIES' && lines[i - 1]?.trim() === '2');
  // What is drawn: a block's parts in place of its INSERT, its fields' definitions (ATTDEF) left out for the values the INSERT carries
  // (ATTRIB, a text where it stands), and the SEQEND that closes them dropped.
  return entitiesFrom(lines, start + 1).flatMap(({ block, ...e }): DxfEntity[] => {
    if (e.type === 'SEQEND') return [];
    if (e.type === 'ATTRIB') return [{ ...e, type: 'TEXT' }];
    const parts = e.type === 'INSERT' && block !== undefined ? blocks.get(block) : undefined;
    if (!parts) return [e];
    const at = e.points[0] ?? { x: 0, y: 0 };
    return parts.filter((p) => p.type !== 'ATTDEF').map((p) => ({ type: p.type, layer: p.layer, closed: p.closed, points: p.points.map((q) => ({ x: q.x + at.x, y: q.y + at.y })) }));
  });
}

/** The extent of the points (group codes 10/11 and 20/21) of the entities on one layer: x and y minima and maxima, in the file's units; undefined when the layer carries nothing. */
export function dxfLayerExtent(dxf: string, layer: string): { x0: number; x1: number; y0: number; y1: number } | undefined {
  const lines = dxf.split(/\r?\n/);
  const start = lines.findIndex((l, i) => l.trim() === 'ENTITIES' && lines[i - 1]?.trim() === '2');
  let out: { x0: number; x1: number; y0: number; y1: number } | undefined;
  for (let i = start + 1; i + 1 < lines.length; i += 2) {
    if (lines[i].trim() !== '0') continue;
    if (lines[i + 1].trim() === 'ENDSEC') break;
    const pairs: [string, string][] = [];
    let j = i + 2;
    for (; j + 1 < lines.length && lines[j].trim() !== '0'; j += 2) pairs.push([lines[j].trim(), lines[j + 1]]);
    if (!pairs.some(([c, v]) => c === '8' && v === layer)) continue;
    for (const [c, v] of pairs) {
      const n = Number(v);
      if (c === '10' || c === '11') out = { ...(out ?? { x0: n, x1: n, y0: Infinity, y1: -Infinity }), x0: Math.min(out?.x0 ?? n, n), x1: Math.max(out?.x1 ?? n, n) };
      if (c === '20' || c === '21') out = { ...(out ?? { x0: Infinity, x1: -Infinity, y0: n, y1: n }), y0: Math.min(out?.y0 ?? n, n), y1: Math.max(out?.y1 ?? n, n) };
    }
  }
  return out;
}

/**
 * The LWPOLYLINEs of a DXF that a strict reader refuses: fewer than two distinct printed vertices, two consecutive vertices printed the same,
 * or (closed) a last vertex printed as the first. Each zero-length segment aborts FreeCAD's DXF import of the whole file.
 */
export function degeneratePolylines(dxf: string): { handle: string; layer: string; why: string }[] {
  const lines = dxf.split(/\r?\n/).map((l) => l.trim());
  const start = lines.findIndex((l, i) => l === 'ENTITIES' && lines[i - 1] === '2');
  const out: { handle: string; layer: string; why: string }[] = [];
  for (let i = start + 1; i + 1 < lines.length; i += 2) {
    if (lines[i] !== '0') continue;
    if (lines[i + 1] === 'ENDSEC') break;
    if (lines[i + 1] !== 'LWPOLYLINE') continue;
    let handle = '';
    let layer = '';
    let closed = false;
    let x: string | null = null;
    const vertices: string[] = [];
    for (let j = i + 2; j + 1 < lines.length && lines[j] !== '0'; j += 2) {
      const code = lines[j];
      const value = lines[j + 1];
      if (code === '5') handle = value;
      else if (code === '8') layer = value;
      else if (code === '70') closed = (Number(value) & 1) === 1;
      else if (code === '10') x = value;
      else if (code === '20' && x !== null) { vertices.push(`${x},${value}`); x = null; }
    }
    const why = new Set(vertices).size < 2 ? 'fewer than two distinct vertices'
      : vertices.some((v, k) => k > 0 && v === vertices[k - 1]) ? 'a vertex repeated'
      : closed && vertices.length > 2 && vertices[0] === vertices[vertices.length - 1] ? 'closed, and the last vertex is the first'
      : '';
    if (why) out.push({ handle, layer, why });
  }
  return out;
}
