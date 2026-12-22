/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * A sheet's paper drawn by its own components with nothing put in the page (`capture-text.ts`, `paper: 'text'`).
 *
 * The paper's components are the ones the Wall and the sheet editor draw with, and they run under React as they do
 * there: their hooks, their stores, their shared memos, their effects. What changes is what React is given to put in
 * the page. Each component is run by a recorder in its place, which keeps what the component returned (its elements,
 * as the component wrote them) and hands React the same tree with every SVG and HTML element taken out: only the
 * components under it are left. React so commits no element at all, and the text writer (`svg-text.ts`) reads the
 * kept elements instead of the page.
 *
 * Nothing of the drawing is written twice: a component changed tomorrow is recorded as changed.
 *
 * What one component returned is walked whole, in the render that returned it (`withoutElements`): that walk is
 * bounded by one component's own elements, not by the sheet. The paper's components each return little (a viewport's
 * line work is a few paths); one that returned tens of thousands of elements itself would be one long render here, as
 * it is in the page.
 *
 * A record belongs to the place its component is drawn at. One element object drawn at two places would have one
 * record for two drawings (two `useId`s, two contexts), so it is refused (`needsReact`), not written.
 */

import { cloneElement, createElement, Fragment, isValidElement, memo, useLayoutEffect, useRef, type ComponentType, type FunctionComponent, type ReactElement, type ReactNode } from 'react';

type Props = Record<string, unknown>;
type Render = (props: Props) => ReactNode;

const MEMO = Symbol.for('react.memo');
const FORWARD_REF = Symbol.for('react.forward_ref');
const CONTEXT = Symbol.for('react.context');
const PROVIDER = Symbol.for('react.provider');

/** A context given to the components under it (`<Context value>`, `<Context.Provider value>`): it draws nothing itself. */
export function givesContext(type: unknown): boolean {
  if (typeof type !== 'object' || type === null) return false;
  const kind = (type as { $$typeof?: unknown }).$$typeof;
  return kind === CONTEXT || kind === PROVIDER;
}

/** What a component is called in a message. */
export function nameOf(type: unknown): string {
  if (typeof type === 'string') return type;
  if (typeof type === 'function') return (type as { displayName?: string }).displayName || type.name || 'a component';
  if (typeof type === 'object' && type !== null) {
    const of = type as { displayName?: string; type?: unknown; render?: unknown };
    return of.displayName || (of.type ? nameOf(of.type) : of.render ? nameOf(of.render) : 'a component');
  }
  return 'a component';
}

/** How a component draws from its props: itself, or what `memo` and `forwardRef` wrap. Null for one this cannot run (a class, a lazy one). */
function renderOf(type: unknown): Render | null {
  if (typeof type === 'function') {
    const isClass = Boolean((type as { prototype?: { isReactComponent?: unknown } }).prototype?.isReactComponent);
    return isClass ? null : (type as Render);
  }
  if (typeof type !== 'object' || type === null) return null;
  const of = type as { $$typeof?: unknown; type?: unknown; render?: unknown };
  if (of.$$typeof === MEMO) return renderOf(of.type);
  if (of.$$typeof === FORWARD_REF && typeof of.render === 'function') {
    const render = of.render as (props: Props, ref: unknown) => ReactNode;
    // As React calls it: the ref beside the props, not among them.
    return (props) => {
      if (!('ref' in props)) return render(props, null);
      const { ref, ...rest } = props;
      return render(rest, ref ?? null);
    };
  }
  return null;
}

/** Props that `memo` takes for the same: each of one is the other's, by `Object.is`. */
function sameProps(a: Props, b: Props): boolean {
  if (a === b) return true;
  const keys = Object.keys(a);
  if (keys.length !== Object.keys(b).length) return false;
  for (const key of keys) if (!Object.prototype.hasOwnProperty.call(b, key) || !Object.is(a[key], b[key])) return false;
  return true;
}

/** How a `memo` component tells that new props draw the same (its own comparison, or React's); null for a component that is not one. */
function memoCompare(type: unknown): ((prev: Props, next: Props) => boolean) | null {
  if (typeof type !== 'object' || type === null) return null;
  const of = type as { $$typeof?: unknown; compare?: unknown };
  if (of.$$typeof !== MEMO) return null;
  return typeof of.compare === 'function' ? (of.compare as (prev: Props, next: Props) => boolean) : sameProps;
}

const TWICE = 'one element drawn in two places';
/** An element stands for the one its `memo` component was last run with; one hop, a few at most. */
const MOST_HOPS = 16;

/** What the components of one paper returned, each under the element that asked for it. */
export class PaperRecords {
  private readonly drawn = new WeakMap<object, { out: ReactNode; by: object }>();
  private readonly standsFor = new WeakMap<object, object>();
  private refused: string | null = null;
  private frozen = false;

  /** Keeps what the component of `element` returned, when React has taken that drawing of it. `by`: the place it is drawn at. */
  keep(element: object, out: ReactNode, by: object): void {
    if (this.frozen) return;
    const held = this.drawn.get(element);
    if (held && held.by !== by) this.refuse(TWICE);
    this.drawn.set(element, { out, by });
  }

  /** The place `by` no longer draws `element` (it is drawn again, or gone). */
  release(element: object, by: object): void {
    if (!this.frozen && this.drawn.get(element)?.by === by) this.drawn.delete(element);
  }

  /** `element` was not run: its `memo` component draws the same as for `drawnAs`, whose record is its own. */
  sameAs(element: object, drawnAs: object): void {
    if (this.frozen || element === drawnAs) return;
    const known = this.standsFor.get(element);
    if (known !== undefined && known !== drawnAs) this.refuse(TWICE);
    this.standsFor.set(element, drawnAs);
  }

  /** What the component of `element` returned; undefined when it was not drawn. */
  of(element: object): { out: ReactNode } | undefined {
    let at = element;
    for (let hop = 0; hop < MOST_HOPS; hop++) {
      const drawn = this.drawn.get(at);
      if (drawn) return drawn;
      const next = this.standsFor.get(at);
      if (next === undefined) return undefined;
      at = next;
    }
    return undefined;
  }

  /** From here on nothing is kept or dropped: a text written over many turns reads the records of one instant. */
  freeze(): void {
    this.frozen = true;
  }

  /** Says the paper holds something that cannot be drawn this way: it is then drawn into the page, React's way. */
  refuse(what: string): void {
    this.refused ??= what;
  }

  /** What could not be drawn this way (the first of it), or null. */
  get needsReact(): string | null {
    return this.refused;
  }
}

interface RecorderProps {
  element: ReactElement<Props>;
  records: PaperRecords;
}

/** One recorder per component, so React keeps a recorder's hooks (they are its component's) only while the component is the same. */
const recorders = new WeakMap<object, ComponentType<RecorderProps>>();

function recorderOf(type: object, render: Render): ComponentType<RecorderProps> {
  const known = recorders.get(type);
  if (known) return known;
  const Recorder: FunctionComponent<RecorderProps> = ({ element, records }) => {
    // This place in the paper: the records are kept under it.
    const place = useRef(null);
    // The component itself, run here: its hooks are this recorder's.
    const out = render(element.props);
    // Kept when React commits this drawing, not when it tries one it may drop (a transition).
    useLayoutEffect(() => {
      records.keep(element, out, place);
      return () => records.release(element, place);
    });
    return withoutElements(out, records);
  };
  Recorder.displayName = `Recorded(${nameOf(type)})`;
  // A `memo` component is not run again for props it takes for the same: its new element stands for the one it was run with.
  const compare = memoCompare(type);
  const made: ComponentType<RecorderProps> = compare === null ? Recorder : memo(Recorder, (prev, next) => {
    if (prev.records !== next.records) return false;
    if (prev.element !== next.element && !compare(prev.element.props, next.element.props)) return false;
    next.records.sameAs(next.element, prev.element);
    return true;
  });
  recorders.set(type, made);
  return made;
}

/** Children spread as arguments are not checked for keys; a list this long is one that was made with keys, and is given as the list it is. */
const SPREAD_UP_TO = 2000;

/** The children of an element that is left out, in its place and under its key; null when no component is among them (nothing for React to keep there). */
function inPlaceOf(key: string | null, children: ReactNode, records: PaperRecords): ReactNode {
  const props = key === null ? null : { key };
  if (!Array.isArray(children)) {
    const inside = withoutElements(children, records);
    return inside === null ? null : createElement(Fragment, props, inside);
  }
  // Each item on its own: the list itself is never handed back to `withoutElements`.
  const inside = children.map((child: ReactNode) => withoutElements(child, records));
  if (inside.every((child) => child === null)) return null;
  return inside.length <= SPREAD_UP_TO ? createElement(Fragment, props, ...inside) : createElement(Fragment, props, inside);
}

/**
 * `node` as React is given it: every component in its place, run by its recorder, and no element, no text. A
 * component that cannot be run by a recorder is left as it is (React draws it) and `records` says so.
 */
export function withoutElements(node: ReactNode, records: PaperRecords): ReactNode {
  if (node === null || node === undefined || typeof node === 'boolean') return null;
  if (typeof node === 'string' || typeof node === 'number' || typeof node === 'bigint') return null;
  if (Array.isArray(node)) return inPlaceOf(null, node, records);
  if (!isValidElement<Props>(node)) {
    records.refuse('a child that is not an element (a portal, a promise, a list that is not an array)');
    return null;
  }
  const { type, key } = node;
  const children = node.props.children as ReactNode;
  if (typeof type === 'string' || type === Fragment) return inPlaceOf(key, children, records);
  if (givesContext(type)) return cloneElement(node, undefined, withoutElements(children, records));
  const render = renderOf(type);
  if (!render) {
    records.refuse(`the component ${nameOf(type)}`);
    return node;
  }
  // No key at all for an element that had none: a null one would be read as the key "null".
  return createElement(recorderOf(type, render), key === null ? { element: node, records } : { key, element: node, records });
}
