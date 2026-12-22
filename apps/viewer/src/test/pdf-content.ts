/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * What a PDF page's content stream paints, read operator by operator: each painted path with its points on the page,
 * the graphics state it is painted with, the clips over it and the layer (optional content) it is in, and each text
 * shown, in the order the page draws them. Two pages that give the same list draw the same, however their operators
 * are grouped into `q` ... `Q` and matrices.
 */

type Token = number | string | Token[];

/** One thing a page draws. Numbers are in points on the page (the stream's base units). */
export interface Painted {
  /** `S`, `f`, `f*`, `B`, `B*` for a path; `text` for a string shown. */
  op: string;
  /** The names of the marked-content properties it is inside (`/OC /OC1 BDC`), outermost first. */
  layers: string[];
  /** A path's subpaths: `m`, `l`, `c` and `h` with their points on the page, flattened to numbers and letters. */
  path: (number | string)[];
  /** The clips over it, each as a path and its rule. */
  clips: (number | string)[][];
  /** The fill colour's numbers, when it fills. */
  fill?: number[];
  /** The stroke: colour, width on the page, dash lengths and phase on the page, cap, join and mitre limit, when it strokes. */
  stroke?: { colour: number[]; width: number; dash: number[]; cap: number; join: number; miter: number };
  /** The graphics-state resource in force (opacity), or ''. */
  gs: string;
  /** A text's string, as the stream writes it. */
  text?: string;
}

function tokens(stream: string): Token[] {
  const out: Token[] = [];
  const stack: Token[][] = [out];
  const n = stream.length;
  let i = 0;
  const top = () => stack[stack.length - 1];
  while (i < n) {
    const c = stream[i];
    if (/\s/.test(c)) { i++; continue; }
    if (c === '%') { while (i < n && stream[i] !== '\n') i++; continue; }
    if (c === '(') {
      let depth = 1;
      let j = i + 1;
      while (j < n && depth > 0) {
        if (stream[j] === '\\') j++;
        else if (stream[j] === '(') depth++;
        else if (stream[j] === ')') depth--;
        j++;
      }
      top().push(stream.slice(i, j));
      i = j;
      continue;
    }
    if (c === '<' && stream[i + 1] !== '<') {
      const j = stream.indexOf('>', i) + 1;
      top().push(stream.slice(i, j));
      i = j;
      continue;
    }
    if (c === '[' || (c === '<' && stream[i + 1] === '<')) {
      const list: Token[] = [];
      top().push(list);
      stack.push(list);
      i += c === '[' ? 1 : 2;
      continue;
    }
    if (c === ']' || (c === '>' && stream[i + 1] === '>')) {
      stack.pop();
      i += c === ']' ? 1 : 2;
      continue;
    }
    let j = i + 1;
    while (j < n && !/[\s()<>[\]%]/.test(stream[j]) && !(stream[j] === '/' && j > i)) j++;
    const word = stream.slice(i, j);
    top().push(/^[+-]?(\d+\.?\d*|\.\d+)$/.test(word) ? parseFloat(word) : word);
    i = j;
  }
  return out;
}

type Matrix = [number, number, number, number, number, number];

interface State {
  ctm: Matrix;
  fill: number[];
  stroke: number[];
  width: number;
  dash: number[];
  phase: number;
  cap: number;
  join: number;
  miter: number;
  gs: string;
  clips: (number | string)[][];
}

/** `m` applied before `ctm`, as `cm` does. */
const concat = (m: Matrix, ctm: Matrix): Matrix => [
  m[0] * ctm[0] + m[1] * ctm[2], m[0] * ctm[1] + m[1] * ctm[3],
  m[2] * ctm[0] + m[3] * ctm[2], m[2] * ctm[1] + m[3] * ctm[3],
  m[4] * ctm[0] + m[5] * ctm[2] + ctm[4], m[4] * ctm[1] + m[5] * ctm[3] + ctm[5],
];

/** Everything the content stream paints, in order. */
export function painted(stream: string): Painted[] {
  const out: Painted[] = [];
  let state: State = { ctm: [1, 0, 0, 1, 0, 0], fill: [0], stroke: [0], width: 1, dash: [], phase: 0, cap: 0, join: 0, miter: 10, gs: '', clips: [] };
  const saved: State[] = [];
  const layers: string[] = [];
  let path: (number | string)[] = [];
  let clip: string | null = null;
  let args: Token[] = [];
  const num = (k: number) => args[k] as number;
  const at = (x: number, y: number) => [state.ctm[0] * x + state.ctm[2] * y + state.ctm[4], state.ctm[1] * x + state.ctm[3] * y + state.ctm[5]];
  const size = () => Math.sqrt(Math.abs(state.ctm[0] * state.ctm[3] - state.ctm[1] * state.ctm[2]));
  const paint = (op: string) => {
    if (clip !== null) state = { ...state, clips: [...state.clips, [...path, clip]] };
    if (op !== 'n' && path.length > 0) {
      const fills = op !== 'S';
      const strokes = op !== 'f' && op !== 'f*';
      const k = size();
      out.push({
        op, layers: [...layers], path, clips: state.clips, gs: state.gs,
        ...(fills ? { fill: state.fill } : {}),
        ...(strokes ? { stroke: { colour: state.stroke, width: state.width * k, dash: [...state.dash.map((d) => d * k), state.phase * k], cap: state.cap, join: state.join, miter: state.miter } } : {}),
      });
    }
    path = [];
    clip = null;
  };
  for (const token of tokens(stream)) {
    if (typeof token !== 'string' || /^[\/(<]/.test(token)) { args.push(token); continue; }
    switch (token) {
      case 'q': saved.push(state); break;
      case 'Q': state = saved.pop() ?? state; break;
      case 'cm': state = { ...state, ctm: concat(args as Matrix, state.ctm) }; break;
      case 'm': case 'l': path.push(token, ...at(num(0), num(1))); break;
      case 'c': path.push('c', ...at(num(0), num(1)), ...at(num(2), num(3)), ...at(num(4), num(5))); break;
      case 'v': case 'y': path.push(token, ...at(num(0), num(1)), ...at(num(2), num(3))); break;
      case 'h': path.push('h'); break;
      case 're': {
        const [x, y, w, h] = args as number[];
        path.push('m', ...at(x, y), 'l', ...at(x + w, y), 'l', ...at(x + w, y + h), 'l', ...at(x, y + h), 'h');
        break;
      }
      case 'W': case 'W*': clip = token; break;
      case 'S': case 'f': case 'f*': case 'B': case 'B*': case 'n': paint(token); break;
      case 's': path.push('h'); paint('S'); break;
      case 'F': paint('f'); break;
      case 'b': path.push('h'); paint('B'); break;
      case 'b*': path.push('h'); paint('B*'); break;
      case 'g': case 'rg': case 'k': state = { ...state, fill: args as number[] }; break;
      case 'G': case 'RG': case 'K': state = { ...state, stroke: args as number[] }; break;
      case 'w': state = { ...state, width: num(0) }; break;
      case 'd': state = { ...state, dash: args[0] as number[], phase: num(1) }; break;
      case 'J': state = { ...state, cap: num(0) }; break;
      case 'j': state = { ...state, join: num(0) }; break;
      case 'M': state = { ...state, miter: num(0) }; break;
      case 'gs': state = { ...state, gs: String(args[0]) }; break;
      case 'BDC': layers.push(String(args[1])); break;
      case 'BMC': layers.push(String(args[0])); break;
      case 'EMC': layers.pop(); break;
      case 'Tj': case 'TJ': case "'": case '"':
        out.push({ op: 'text', layers: [...layers], path: [], clips: state.clips, gs: state.gs, text: JSON.stringify(args.at(-1)) });
        break;
      default: break;
    }
    args = [];
  }
  return out;
}

/** The first difference between two painted lists, numbers compared within `tolerance` points; null when they draw the same. */
export function paintedDifference(a: readonly Painted[], b: readonly Painted[], tolerance = 1e-6): string | null {
  const same = (x: unknown, y: unknown): boolean => {
    if (typeof x === 'number' && typeof y === 'number') return Math.abs(x - y) <= tolerance;
    if (Array.isArray(x) && Array.isArray(y)) return x.length === y.length && x.every((v, i) => same(v, y[i]));
    if (x && y && typeof x === 'object' && typeof y === 'object') {
      const keys = new Set([...Object.keys(x), ...Object.keys(y)]);
      return [...keys].every((k) => same((x as Record<string, unknown>)[k], (y as Record<string, unknown>)[k]));
    }
    return x === y;
  };
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    if (!same(a[i], b[i])) return `painted item ${i} differs:\n${JSON.stringify(a[i])?.slice(0, 600)}\n${JSON.stringify(b[i])?.slice(0, 600)}`;
  }
  return null;
}
