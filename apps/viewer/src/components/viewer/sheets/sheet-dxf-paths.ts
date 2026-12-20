/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/** An SVG path's points for the sheet's DXF (`sheet-dxf.ts`): its subpaths, straight or sampled, and a polyline cut to its viewport. */

export type P = { x: number; y: number };
export type Rect = { x0: number; y0: number; x1: number; y1: number };

/** The step a curve is sampled at, paper millimetres. */
export const SAMPLE_MM = 0.5;
/** A path of straight lines only: read as written, not sampled. */
export const STRAIGHT = /^[MLHVZmlhvz0-9eE.,\s+-]*$/;

/** Subpaths of a straight-only path `d` (absolute and relative M/L/H/V/Z), local units. */
export function straightSubpaths(d: string): { pts: P[]; closed: boolean }[] {
  const out: { pts: P[]; closed: boolean }[] = [];
  const tokens = d.match(/[MLHVZmlhvz]|-?\d*\.?\d+(?:e[-+]?\d+)?/gi) ?? [];
  let cmd = 'M', cur: P = { x: 0, y: 0 }, start: P = cur, path: { pts: P[]; closed: boolean } | null = null;
  for (let i = 0; i < tokens.length;) {
    const tok = tokens[i];
    if (/[A-Za-z]/.test(tok)) {
      cmd = tok;
      i++;
      if (cmd === 'Z' || cmd === 'z') {
        if (path) path.closed = true;
        cur = start;
        path = null;
      }
      continue;
    }
    const num = (k: number) => Number(tokens[i + k]);
    const moved = cmd === 'M' || cmd === 'm';
    switch (cmd) {
      case 'M': case 'm':
        cur = cmd === 'm' ? { x: cur.x + num(0), y: cur.y + num(1) } : { x: num(0), y: num(1) };
        start = cur;
        path = { pts: [cur], closed: false };
        out.push(path);
        cmd = cmd === 'm' ? 'l' : 'L';
        i += 2;
        break;
      case 'L': case 'l':
        cur = cmd === 'l' ? { x: cur.x + num(0), y: cur.y + num(1) } : { x: num(0), y: num(1) };
        i += 2;
        break;
      case 'H': case 'h':
        cur = { x: cmd === 'h' ? cur.x + num(0) : num(0), y: cur.y };
        i += 1;
        break;
      default:
        cur = { x: cur.x, y: cmd === 'v' ? cur.y + num(0) : num(0) };
        i += 1;
    }
    if (!moved) {
      if (!path) {
        path = { pts: [start], closed: false };
        out.push(path);
      }
      path.pts.push(cur);
    }
  }
  return out;
}

/** Any path `d` as sampled subpaths: each `M…` run measured on a scratch path beside `el`. */
export function sampledSubpaths(el: SVGGraphicsElement, d: string): { pts: P[]; closed: boolean }[] {
  const out: { pts: P[]; closed: boolean }[] = [];
  const scratch = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  el.parentNode?.insertBefore(scratch, el);
  try {
    for (const sub of d.split(/(?=[Mm])/).filter((s) => s.trim())) {
      scratch.setAttribute('d', sub);
      const length = scratch.getTotalLength();
      const n = Math.max(2, Math.ceil(length / SAMPLE_MM));
      const pts = Array.from({ length: n + 1 }, (_, i) => {
        const q = scratch.getPointAtLength((length * i) / n);
        return { x: q.x, y: q.y };
      });
      out.push({ pts, closed: /[Zz]\s*$/.test(sub) });
    }
  } finally {
    scratch.remove();
  }
  return out;
}

/** Cut a polyline to `clip`, segment by segment (Liang–Barsky); the pieces that stay. */
export function clipPolyline(pts: P[], clip: Rect | null): P[][] {
  if (!clip) return [pts];
  const pieces: P[][] = [];
  let current: P[] = [];
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i];
    const dx = b.x - a.x, dy = b.y - a.y;
    let t0 = 0, t1 = 1;
    const edges: [number, number][] = [[-dx, a.x - clip.x0], [dx, clip.x1 - a.x], [-dy, a.y - clip.y0], [dy, clip.y1 - a.y]];
    let inside = true;
    for (const [p, q] of edges) {
      if (Math.abs(p) < 1e-12) { if (q < 0) { inside = false; break; } continue; }
      const r = q / p;
      if (p < 0) t0 = Math.max(t0, r); else t1 = Math.min(t1, r);
      if (t0 > t1) { inside = false; break; }
    }
    if (!inside) {
      if (current.length > 1) pieces.push(current);
      current = [];
      continue;
    }
    const s = { x: a.x + dx * t0, y: a.y + dy * t0 }, e = { x: a.x + dx * t1, y: a.y + dy * t1 };
    if (current.length === 0 || t0 > 0) {
      if (current.length > 1) pieces.push(current);
      current = [s];
    }
    current.push(e);
    if (t1 < 1) {
      pieces.push(current);
      current = [];
    }
  }
  if (current.length > 1) pieces.push(current);
  return pieces;
}
