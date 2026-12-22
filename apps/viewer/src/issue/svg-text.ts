/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * A sheet's SVG text written from the elements its components returned (`paper-records.ts`), not from the page: the
 * text `sheetSvgText` gives for the same paper drawn into the page by React, character for character.
 *
 * Two things decide that text, and both are followed here rather than drawn again:
 *
 * - What React puts in the page for an element: which of its props become attributes, under which names, in which
 *   order (the props' own), written how (`'' + value`); which children become text. Only the names known to be
 *   written plainly are written (`AS_WRITTEN`, `RENAMED`, `data-*`, `aria-*`). Anything else, an element or a prop
 *   React treats in a way of its own (`style`, a link in a namespace, a `foreignObject`), is refused (`NeedsReact`),
 *   and the issue draws that sheet into the page instead.
 * - How the page's `XMLSerializer` writes an element: what it escapes in an attribute and in text, and how it closes
 *   an element with nothing in it. Those are asked of the serializer itself, once (`dialect`), and the paper's own
 *   `<svg>` tag is written by it (`documentAround`), through the export's own `sheetSvgText`.
 *
 * What the export leaves out (`EDITING_AIDS`) is left out here.
 *
 * Attributes are written in the order of the element's props. The page holds them in the order they were first set: an
 * element already in the page that gains an attribute on a later render has it last there, whatever its place among
 * the props. The props' order is the one followed here (it is what a paper drawn once gives); the paper's components
 * keep to it by not putting an element in the page before its attributes are known (`paper-capture.ts`).
 */

import { Fragment, isValidElement, type ReactNode } from 'react';
import { sheetSvgText } from '@/components/viewer/sheets/sheet-export';
import type { ProjectSheet } from '@/project/types';
import { givesContext, nameOf } from './paper-records';

const SVG_NS = 'http://www.w3.org/2000/svg';

type Props = Record<string, unknown>;

/** The paper holds something this does not write: `what`. The sheet is drawn into the page, React's way. */
export class NeedsReact extends Error {
  constructor(readonly what: string) {
    super(`the sheet's text is not written without the page: ${what}`);
    this.name = 'NeedsReact';
  }
}

/** The elements written: those React makes as plain SVG elements, with no handling of their own. */
const ELEMENTS = new Set(['g', 'path', 'rect', 'line', 'text', 'tspan', 'circle', 'ellipse', 'polygon', 'polyline', 'image', 'clipPath', 'defs', 'use', 'pattern', 'mask', 'marker', 'linearGradient', 'radialGradient', 'stop', 'symbol']);

/** Props React writes as an attribute of the same name, case kept. */
const AS_WRITTEN = new Set([
  'x', 'y', 'x1', 'y1', 'x2', 'y2', 'cx', 'cy', 'r', 'rx', 'ry', 'd', 'dx', 'dy', 'fill', 'stroke', 'opacity', 'transform', 'points', 'id', 'offset',
  'width', 'height', 'href', 'viewBox', 'preserveAspectRatio', 'textLength', 'lengthAdjust', 'clipPathUnits', 'patternUnits', 'patternContentUnits',
  'patternTransform', 'gradientUnits', 'gradientTransform', 'markerWidth', 'markerHeight', 'markerUnits', 'refX', 'refY', 'orient', 'startOffset', 'spreadMethod',
]);

/** Props React writes under another name (its own table of SVG names). */
const RENAMED: Readonly<Record<string, string>> = {
  className: 'class', alignmentBaseline: 'alignment-baseline', baselineShift: 'baseline-shift', clipPath: 'clip-path', clipRule: 'clip-rule',
  dominantBaseline: 'dominant-baseline', fillOpacity: 'fill-opacity', fillRule: 'fill-rule', fontFamily: 'font-family', fontSize: 'font-size',
  fontStretch: 'font-stretch', fontStyle: 'font-style', fontVariant: 'font-variant', fontWeight: 'font-weight', letterSpacing: 'letter-spacing',
  markerEnd: 'marker-end', markerMid: 'marker-mid', markerStart: 'marker-start', paintOrder: 'paint-order', pointerEvents: 'pointer-events',
  shapeRendering: 'shape-rendering', stopColor: 'stop-color', stopOpacity: 'stop-opacity', strokeDasharray: 'stroke-dasharray',
  strokeDashoffset: 'stroke-dashoffset', strokeLinecap: 'stroke-linecap', strokeLinejoin: 'stroke-linejoin', strokeMiterlimit: 'stroke-miterlimit',
  strokeOpacity: 'stroke-opacity', strokeWidth: 'stroke-width', textAnchor: 'text-anchor', textDecoration: 'text-decoration',
  textRendering: 'text-rendering', vectorEffect: 'vector-effect', wordSpacing: 'word-spacing', writingMode: 'writing-mode',
};

/** Props that are never attributes. */
const NOT_ATTRIBUTES = new Set(['children', 'key', 'ref']);
const DATA_OR_ARIA = /^(data|aria)-[A-Za-z0-9_.:-]+$/;
/** A `javascript:` address, which React replaces with one of its own. */
const SCRIPT_ADDRESS = new RegExp('^[\\u0000-\\u001f ]*j[\\r\\n\\t]*a[\\r\\n\\t]*v[\\r\\n\\t]*a[\\r\\n\\t]*s[\\r\\n\\t]*c[\\r\\n\\t]*r[\\r\\n\\t]*i[\\r\\n\\t]*p[\\r\\n\\t]*t[\\r\\n\\t]*:', 'i');

/** A value as React writes it in an attribute or as text. */
const written = (value: unknown): string => '' + (value as string);

/**
 * The attributes React gives an SVG element with `props`, in the order it sets them (the props' own). `paper`: the
 * paper's own `<svg>`, which also says its namespace.
 */
function attributesOf(props: Readonly<Props>, paper = false): [name: string, value: string][] {
  const out: [string, string][] = [];
  for (const key of Object.keys(props)) {
    const value = props[key];
    if (value === null || value === undefined || NOT_ATTRIBUTES.has(key)) continue;
    const kind = typeof value;
    if (DATA_OR_ARIA.test(key)) {
      if (kind !== 'function' && kind !== 'symbol') out.push([key, written(value)]);
      continue;
    }
    // A handler is listened for, not written.
    if (key.length > 2 && (key[0] === 'o' || key[0] === 'O') && (key[1] === 'n' || key[1] === 'N')) continue;
    const name = RENAMED[key] ?? (AS_WRITTEN.has(key) || (paper && key === 'xmlns') ? key : null);
    if (name === null) throw new NeedsReact(`the attribute ${key}`);
    if (kind === 'function' || kind === 'symbol' || kind === 'boolean') continue;
    // An empty address is not written; anything else is, as its text (an empty list too).
    if (key === 'href' && value === '') continue;
    const text = written(value);
    if (key === 'href' && SCRIPT_ADDRESS.test(text)) throw new NeedsReact('a javascript: address');
    out.push([name, text]);
  }
  return out;
}

/** Whether the export leaves the element out (`EDITING_AIDS` of `sheet-export.ts`). */
const leftOut = (props: Readonly<Props>): boolean => {
  const says = (key: string) => props[key] !== null && props[key] !== undefined && written(props[key]) === 'true';
  return says('data-export-ignore') || says('data-print-ignore');
};

/** How this page's `XMLSerializer` writes. */
interface Dialect {
  attribute: (value: string) => string;
  text: (value: string) => string;
  /** What ends an element with nothing in it, after its attributes; null: it is written open and closed. */
  empty: string | null;
}

/** The characters a serializer may write another way. */
const MAY_BE_ESCAPED = ['&', '<', '>', '"', "'", '\t', '\n', '\r', '\u00a0', '\u0085', '\u2028', '\u2029'];

function escaper(asWritten: (ch: string) => string): (value: string) => string {
  const escaped = new Map<string, string>();
  for (const ch of MAY_BE_ESCAPED) {
    const now = asWritten(ch);
    if (now !== ch) escaped.set(ch, now);
  }
  if (escaped.size === 0) return (value) => value;
  const set = `[${[...escaped.keys()].map((ch) => `\\u${ch.charCodeAt(0).toString(16).padStart(4, '0')}`).join('')}]`;
  const has = new RegExp(set);
  const each = new RegExp(set, 'g');
  return (value) => (has.test(value) ? value.replace(each, (ch) => escaped.get(ch) ?? ch) : value);
}

let asked: Dialect | null = null;

/** The serializer's ways, asked of it once: one small element written with each character that may be escaped. */
function dialect(): Dialect {
  if (asked) return asked;
  const serializer = new XMLSerializer();
  const outer = document.createElementNS(SVG_NS, 'g');
  const inner = document.createElementNS(SVG_NS, 'g');
  outer.appendChild(inner);
  const read = (pattern: RegExp): string => {
    const found = pattern.exec(serializer.serializeToString(outer));
    if (!found) throw new NeedsReact('this page\'s XML as its serializer writes it');
    return found[1];
  };
  inner.setAttribute('a', 'x');
  const text = serializer.serializeToString(outer);
  const closed = /a="x"(\s*\/>)/.exec(text);
  if (!closed && !text.includes('a="x"></g>')) throw new NeedsReact('this page\'s XML as its serializer writes it');
  const attribute = escaper((ch) => {
    inner.setAttribute('a', `x${ch}x`);
    return read(/a="x([\s\S]*)x"/);
  });
  inner.setAttribute('a', 'x');
  const inText = escaper((ch) => {
    inner.textContent = `x${ch}x`;
    return read(/a="x">x([\s\S]*)x<\/g>/);
  });
  asked = { attribute, text: inText, empty: closed ? closed[1] : null };
  return asked;
}

/** What closes an element once what is in it is known. */
class Close {
  constructor(readonly tag: string, readonly slot: number, readonly lengthBefore: number) {}
}

/**
 * Writes the text of `children` (what stands inside the paper's `<svg>`) in steps. `drawnBy` gives what a component
 * returned (`PaperRecords.of`).
 */
export class SvgTextWriter {
  private readonly parts: string[] = [];
  private length = 0;
  /** The parts joined so far (`gather`), and how many of them. */
  private whole = '';
  private gathered = 0;
  private readonly todo: unknown[] = [];
  private readonly how = dialect();

  constructor(children: unknown, private readonly drawnBy: (element: object) => { out: ReactNode } | undefined) {
    this.todo.push(children);
  }

  /**
   * Writes at most `most` more nodes (an element, a text, a component's result), and stops sooner once they came to
   * `mostChars` characters: a node's cost is what it writes, and one pen's path data is megabytes. At least one node
   * is written. True when the text is whole.
   */
  step(most: number, mostChars = Infinity): boolean {
    const until = this.length + mostChars;
    for (let n = 0; n < most; n++) {
      if (this.todo.length === 0) return true;
      this.write(this.todo.pop());
      if (this.length >= until) break;
    }
    return this.todo.length === 0;
  }

  /**
   * Joins about `mostChars` more characters of the written text (at least one part), once `step` said it is whole: a
   * large sheet's text is not copied together in one go. True when all of it is joined. The pieces are put end to end
   * without being copied again; whoever first reads the text as one flat string pays that copy, as with any string.
   */
  gather(mostChars: number): boolean {
    if (this.todo.length > 0) throw new Error('a text is joined once it is whole');
    let end = this.gathered;
    let chars = 0;
    while (end < this.parts.length) {
      chars += this.parts[end++].length;
      if (chars >= mostChars) break;
    }
    if (end > this.gathered) this.whole += this.parts.slice(this.gathered, end).join('');
    this.gathered = end;
    return end === this.parts.length;
  }

  /** The text written so far; whole once `step` said so. */
  text(): string {
    return this.gathered === this.parts.length ? this.whole : this.whole + this.parts.slice(this.gathered).join('');
  }

  private push(text: string): void {
    this.parts.push(text);
    this.length += text.length;
  }

  private write(node: unknown): void {
    if (node instanceof Close) {
      if (this.length === node.lengthBefore) this.parts[node.slot] = this.how.empty ?? `></${node.tag}>`;
      else {
        this.parts[node.slot] = '>';
        this.push(`</${node.tag}>`);
      }
      return;
    }
    if (node === null || node === undefined || typeof node === 'boolean') return;
    if (typeof node === 'string') {
      if (node !== '') this.push(this.how.text(node));
      return;
    }
    if (typeof node === 'number' || typeof node === 'bigint') {
      this.push(this.how.text(written(node)));
      return;
    }
    if (Array.isArray(node)) {
      for (let i = node.length - 1; i >= 0; i--) this.todo.push(node[i]);
      return;
    }
    if (!isValidElement<Props>(node)) throw new NeedsReact('a child that is not an element');
    const { type, props } = node;
    if (typeof type === 'string') {
      this.open(type, props);
      return;
    }
    if (type === Fragment || givesContext(type)) {
      this.todo.push(props.children);
      return;
    }
    const drawn = this.drawnBy(node);
    if (!drawn) throw new NeedsReact(`the component ${nameOf(type)}, which was not drawn`);
    this.todo.push(drawn.out);
  }

  private open(tag: string, props: Readonly<Props>): void {
    if (leftOut(props)) return;
    if (!ELEMENTS.has(tag)) throw new NeedsReact(`the element ${tag}`);
    let head = `<${tag}`;
    for (const [name, value] of attributesOf(props)) head += ` ${name}="${this.how.attribute(value)}"`;
    this.push(head);
    // How the tag ends is known when what is in it is written (`Close`).
    const slot = this.parts.push('') - 1;
    this.todo.push(new Close(tag, slot, this.length));
    this.todo.push(props.children);
  }
}

/** The paper's own `<svg>` element among what the components returned, by the sheet it says it is; null when it is not there. */
export function paperElement(from: unknown, sheetId: string, drawnBy: (element: object) => { out: ReactNode } | undefined): { props: Readonly<Props> } | null {
  const todo: unknown[] = [from];
  while (todo.length > 0) {
    const node = todo.pop();
    if (Array.isArray(node)) {
      for (let i = node.length - 1; i >= 0; i--) todo.push(node[i]);
      continue;
    }
    if (!isValidElement<Props>(node)) continue;
    if (node.type === 'svg' && node.props['data-sheet-id'] === sheetId) return node;
    if (typeof node.type === 'string' || node.type === Fragment || givesContext(node.type)) todo.push(node.props.children);
    else todo.push(drawnBy(node)?.out);
  }
  return null;
}

/**
 * The document round the paper's `inside`: the `<svg>` tag with the attributes React gives it, as the export writes it
 * (`sheetSvgText`: sized in millimetres, its class taken off), written by the page's serializer from an element with
 * nothing in it.
 */
export function documentAround(paper: Readonly<Props>, sheet: ProjectSheet, inside: string): string {
  const svg = document.createElementNS(SVG_NS, 'svg');
  for (const [name, value] of attributesOf(paper, true)) svg.setAttribute(name, value);
  const empty = sheetSvgText(svg, sheet);
  if (inside === '') return empty;
  const open = /^([\s\S]*?)(\s*\/>|><\/svg>)$/.exec(empty);
  if (!open) throw new NeedsReact('the paper\'s own element as this page\'s serializer writes it');
  return `${open[1]}>${inside}</svg>`;
}
