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
 */

import { cloneElement, createElement, Fragment, isValidElement, useLayoutEffect, type FunctionComponent, type ReactElement, type ReactNode } from 'react';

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
    return (props) => render(props, props.ref ?? null);
  }
  return null;
}

/** What the components of one paper returned, each under the element that asked for it. */
export class PaperRecords {
  private readonly drawn = new WeakMap<object, { out: ReactNode }>();
  private refused: string | null = null;

  /** Keeps what the component of `element` returned, when React has taken that drawing of it. */
  keep(element: object, out: ReactNode): void {
    this.drawn.set(element, { out });
  }

  /** What the component of `element` returned; undefined when it was not drawn. */
  of(element: object): { out: ReactNode } | undefined {
    return this.drawn.get(element);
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
const recorders = new WeakMap<object, FunctionComponent<RecorderProps>>();

function recorderOf(type: object, render: Render): FunctionComponent<RecorderProps> {
  const known = recorders.get(type);
  if (known) return known;
  const Recorder: FunctionComponent<RecorderProps> = ({ element, records }) => {
    // The component itself, run here: its hooks are this recorder's.
    const out = render(element.props);
    // Kept when React commits this drawing, not when it tries one it may drop (a transition).
    useLayoutEffect(() => {
      records.keep(element, out);
    });
    return withoutElements(out, records);
  };
  Recorder.displayName = `Recorded(${nameOf(type)})`;
  recorders.set(type, Recorder);
  return Recorder;
}

/** Children spread as arguments are not checked for keys; a list this long is one that was made with keys. */
const SPREAD_UP_TO = 2000;

/** The children of an element that is left out, in its place and under its key. */
function inPlaceOf(key: string | null, children: ReactNode, records: PaperRecords): ReactNode {
  const props = key === null ? null : { key };
  if (Array.isArray(children) && children.length <= SPREAD_UP_TO) return createElement(Fragment, props, ...children.map((child: ReactNode) => withoutElements(child, records)));
  return createElement(Fragment, props, withoutElements(children, records));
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
