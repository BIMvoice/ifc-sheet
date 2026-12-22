/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The text writer against the page (`svg-text.ts`, `paper-records.ts`): a small paper drawn into the page by React and
 * read with `sheetSvgText`, and the same paper run with no element in the page and written as text, are the same
 * text. The paper holds what decides the text: props that are renamed, left out or written as they are, values that
 * are numbers, booleans, empty or absent, text and attributes with characters the serializer escapes, elements with
 * nothing in them, what the export leaves out, and components with hooks behind `memo`, `forwardRef` and a context.
 *
 * And what a larger paper brings: a list of ten thousand children, a component that draws itself again after its first
 * drawing, components that return a list, a text, a number or nothing, a `memo` component left alone for the same
 * props, steps that end on the characters written, and one element drawn in two places, which is refused.
 *
 * Only React's generated ids are normalised (`useId` counts up across the page).
 */

import '@/test/setup-dom.js';
import { afterEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { act, Component, createContext, createRef, forwardRef, Fragment, memo, useContext, useEffect, useId, useMemo, useState, type ReactElement, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { sheetSvgText } from '@/components/viewer/sheets/sheet-export';
import type { ProjectSheet } from '@/project/types';
import { PaperRecords, withoutElements } from './paper-records.js';
import { documentAround, NeedsReact, paperElement, SvgTextWriter } from './svg-text.js';

const SHEET: ProjectSheet = { id: 's1', number: 'A-101', name: 'Plan', createdAt: 0 };

const mounted: { root: Root; host: HTMLElement }[] = [];
function mount(node: ReactNode): HTMLElement {
  const host = document.createElement('div');
  document.body.appendChild(host);
  const root = createRoot(host);
  act(() => root.render(node));
  mounted.push({ root, host });
  return host;
}
afterEach(() => {
  for (const { root, host } of mounted.splice(0)) {
    act(() => root.unmount());
    host.remove();
  }
});

function withoutGeneratedIds(text: string): string {
  const seen = new Map<string, string>();
  return text.replace(/:r[0-9a-z]+:|«r[0-9a-z]+»|_r_[0-9a-z]+_/g, (id) => {
    if (!seen.has(id)) seen.set(id, `generated-id-${seen.size}`);
    return seen.get(id)!;
  });
}

/** The text of the paper that is in the page under `host`. */
function readFrom(host: HTMLElement): string {
  const svg = host.querySelector<SVGSVGElement>('svg[data-sheet-id]');
  assert.ok(svg, 'the paper is in the page');
  return withoutGeneratedIds(sheetSvgText(svg, SHEET));
}

/** The paper's text read from the page, React's way. */
const fromPage = (paper: ReactElement): string => readFrom(mount(paper));

/** The text of `paper` from what its components returned (`records`), `nodes` and `chars` at a step; and how many steps it took. */
function textOf(paper: ReactElement, records: PaperRecords, nodes = 1_000_000, chars = Infinity): { text: string; steps: number } {
  if (records.needsReact !== null) throw new NeedsReact(records.needsReact);
  const drawnBy = (element: object) => records.of(element);
  const svg = paperElement(drawnBy(paper)?.out, SHEET.id, drawnBy);
  assert.ok(svg, 'the paper is among what the components returned');
  const writer = new SvgTextWriter(svg.props.children, drawnBy);
  let steps = 1;
  while (!writer.step(nodes, chars)) steps++;
  // Joined in pieces of the same size: the text is the same however it is joined.
  let pieces = 1;
  while (!writer.gather(chars)) pieces++;
  assert.ok(chars === Infinity ? pieces === 1 : pieces >= 1);
  return { text: withoutGeneratedIds(documentAround(svg.props, SHEET, writer.text())), steps };
}

/** The paper's text written with no element in the page, `nodes` and `chars` at a step; and how many steps it took. */
function asText(paper: ReactElement, nodes = 1_000_000, chars = Infinity): { text: string; steps: number } {
  const records = new PaperRecords();
  const host = mount(withoutElements(paper, records));
  if (records.needsReact !== null) throw new NeedsReact(records.needsReact);
  assert.equal(host.childNodes.length, 0, 'React put nothing in the page');
  return textOf(paper, records, nodes, chars);
}

const Ink = createContext('#000');

const Label = memo(function Label({ text }: { text: string }) {
  const id = useId();
  const width = useMemo(() => text.length * 2, [text]);
  const ink = useContext(Ink);
  return (
    <g>
      <clipPath id={id}><rect x={0} y={0} width={width} height={3} /></clipPath>
      <text clipPath={`url(#${id})`} fontSize={2.5} fontWeight={700} fontFamily="ui-sans-serif, system-ui, sans-serif" textAnchor="middle" textLength={width || undefined} lengthAdjust="spacing" fill={ink}>{text}</text>
    </g>
  );
});

const Frame = forwardRef<SVGSVGElement, { children: ReactNode }>(function Frame({ children }, ref) {
  return <svg ref={ref} data-sheet-id={SHEET.id} xmlns="http://www.w3.org/2000/svg" width={840} height={594} viewBox="0 0 420 297" className="block bg-white">{children}</svg>;
});

function Paper({ extra }: { extra?: ReactNode }) {
  const [n] = useState(3);
  return (
    <div className="relative" style={{ left: 0 }}>
      <span aria-hidden className="pin" />
      <Frame>
        <rect data-export-ignore-dxf="true" x={0} y={0} width={420} height={297} fill="#fff" />
        <g data-sheet-notes="" data-on={true} data-off={false} data-none={undefined} strokeWidth={0.25} strokeDasharray={undefined} fillRule="evenodd" transform={n > 5 ? 'scale(2)' : undefined} onClick={() => {}}>
          {[1, 2, 3].map((i) => <path key={i} d={`M${i} 0L${i} ${n}`} stroke="#000" strokeLinejoin="round" fill="none" />)}
          {null}{false}{''}
        </g>
        <g />
        <g>{''}</g>
        <text x={1.5} y={0}>{'a < b & "c" > d\u00a0\'e\''}{' '}{12}{0}</text>
        <text data-title={'5 < 6 & "x" > y\tend\nline \'q\''}>{'tab\there\nnext'}</text>
        <image href="data:image/png;base64,AAAA" x={0} y={0} width={1} height={1} preserveAspectRatio="none" opacity={0.5} />
        <g data-export-ignore="true" style={{ cursor: 'pointer' }}><Label text="for the mouse" /></g>
        <path data-print-ignore="true" d="M0 0" />
        <Ink.Provider value="#52525b">
          <Label text="Scale 1:50" />
          <><Label text="" /><line x1={0} y1={0} x2={1} y2={1} stroke="#000" strokeWidth={0.18} /></>
        </Ink.Provider>
        {extra}
      </Frame>
    </div>
  );
}

describe('a paper written as text is the paper read from the page', () => {
  it('the same text, character for character', () => {
    const page = fromPage(<Paper />);
    const { text } = asText(<Paper />);
    assert.equal(text, page);
    // The paper is not an empty one that would compare equal whatever is written.
    assert.ok(text.includes('stroke-linejoin="round"') && text.includes('Scale 1:50') && !text.includes('for the mouse'), text);
  });

  it('the same text whether it is written in one step or node by node', () => {
    const whole = asText(<Paper />);
    const byNode = asText(<Paper />, 1);
    assert.equal(byNode.text, whole.text);
    assert.equal(whole.steps, 1);
    assert.ok(byNode.steps > 20, `${byNode.steps} steps`);
  });

  it('an empty paper is written as the page writes it', () => {
    const Empty = () => <Frame>{null}</Frame>;
    assert.equal(asText(<Empty />).text, fromPage(<Empty />));
  });

  it('what React treats in a way of its own is refused, by name, not written', () => {
    class Old extends Component {
      override render(): ReactNode {
        return <g />;
      }
    }
    const refused = (extra: ReactNode): string => {
      try {
        asText(<Paper extra={extra} />);
      } catch (error) {
        if (error instanceof NeedsReact) return error.what;
        throw error;
      }
      return 'written';
    };
    assert.match(refused(<g style={{ opacity: 0.5 }} />), /style/);
    assert.match(refused(<foreignObject x={0} y={0} width={1} height={1} />), /foreignObject/);
    assert.match(refused(<image href="javascript:void(0)" />), /javascript/);
    assert.match(refused(<Old />), /Old/);
    assert.equal(refused(<g data-anything="1" />), 'written');
  });

  it('a list of ten thousand children, some of them components, is written as the page writes it', () => {
    const Mark = ({ i }: { i: number }) => <circle cx={i} cy={0} r={0.5} />;
    const Long = () => (
      <Frame>
        <g>{Array.from({ length: 10_000 }, (_, i) => (i % 500 === 0 ? <Mark key={i} i={i} /> : <path key={i} d={`M${i} 0L${i} 1`} />))}</g>
        <g>{Array.from({ length: 2001 }, (_, i) => <line key={i} x1={i} y1={0} x2={i} y2={1} />)}</g>
      </Frame>
    );
    const page = fromPage(<Long />);
    const { text } = asText(<Long />);
    assert.equal(text, page);
    assert.deepEqual([text.match(/<circle /g)?.length, text.match(/<path /g)?.length, text.match(/<line /g)?.length], [20, 9980, 2001]);
  });

  it('a component that draws itself again after its first drawing is written as it was last drawn', () => {
    function Late() {
      const [n, setN] = useState(1);
      useEffect(() => {
        if (n < 3) setN(n + 1);
      }, [n]);
      return <g data-rows={n}>{Array.from({ length: n }, (_, i) => <Label key={i} text={`row ${i}`} />)}</g>;
    }
    const Settling = () => <Frame><Late /></Frame>;
    const page = fromPage(<Settling />);
    const { text } = asText(<Settling />);
    assert.equal(text, page);
    assert.ok(text.includes('data-rows="3"') && text.includes('row 2'), text);
  });

  it('components that return a list, a text, a number or nothing, a keyed Fragment, and a forwardRef under memo', () => {
    const Many = () => [<rect key="a" x={0} y={0} width={1} height={1} />, <Label key="b" text="in a list" />];
    const Word = () => 'a word & more';
    const Count = () => 12;
    const Nothing = () => null;
    const refAmongProps: boolean[] = [];
    const Framed = memo(forwardRef<SVGGElement, { children?: ReactNode }>(function Framed(props, ref) {
      refAmongProps.push('ref' in props);
      return <g ref={ref} data-framed="">{props.children}</g>;
    }));
    const Tops = () => (
      <Frame>
        <g><Many /></g>
        <text><Word /></text>
        <text>{'n = '}<Count /></text>
        <g><Nothing /></g>
        {['x', 'y'].map((k) => <Fragment key={k}><Label text={k} /><line x1={0} y1={0} x2={1} y2={1} /></Fragment>)}
        <Framed ref={createRef<SVGGElement>()}><Label text="under memo and forwardRef" /></Framed>
      </Frame>
    );
    const page = fromPage(<Tops />);
    const { text } = asText(<Tops />);
    assert.equal(text, page);
    assert.ok(text.includes('in a list') && text.includes('a word &amp; more') && text.includes('n = 12') && text.includes('under memo and forwardRef'), text);
    // The ref is given beside the props, as React gives it, both ways.
    assert.deepEqual(refAmongProps, [false, false]);
  });

  it('a memo component is run again only for new props, and is written either way', () => {
    let runs = 0;
    const Counted = memo(function Counted({ text }: { text: string }) {
      runs++;
      return <text>{text}</text>;
    });
    const parent: { again: () => void } = { again: () => {} };
    function Parent() {
      const [n, setN] = useState(0);
      parent.again = () => setN((v) => v + 1);
      return <Frame><g data-n={n} /><Counted text="kept" /><Counted text={`changed ${n}`} /></Frame>;
    }
    const inPage = mount(<Parent />);
    act(() => parent.again());
    const page = readFrom(inPage);
    assert.equal(runs, 3, 'in the page: the one whose props changed was run again');

    runs = 0;
    const records = new PaperRecords();
    const paper = <Parent />;
    mount(withoutElements(paper, records));
    assert.equal(runs, 2);
    act(() => parent.again());
    assert.equal(runs, 3, 'under the recorders: only the one whose props changed was run again');
    const { text } = textOf(paper, records);
    assert.equal(text, page);
    assert.ok(text.includes('data-n="1"') && text.includes('>kept<') && text.includes('>changed 1<'), text);
  });

  it('a step ends on the characters written as well as on the nodes, and the text is the same', () => {
    const pen = `M0 0${'L1 1'.repeat(5000)}`;
    const Pens = () => <Frame>{Array.from({ length: 10 }, (_, i) => <path key={i} d={pen} />)}</Frame>;
    const whole = asText(<Pens />);
    const byChars = asText(<Pens />, 1_000_000, 30_000);
    assert.equal(byChars.text, whole.text);
    assert.equal(whole.steps, 1);
    assert.ok(byChars.steps >= 5, `${byChars.steps} steps for ten pens of ${pen.length} characters, 30000 a step`);
    assert.equal(asText(<Pens />, 1_000_000, 1).text, whole.text);
  });

  it('one element drawn in two places is refused, not written twice from one record', () => {
    const mark = <Label text="twice" />;
    const Twice = () => <Frame>{mark}<g>{mark}</g></Frame>;
    assert.throws(() => asText(<Twice />), (error: unknown) => error instanceof NeedsReact && /two places/.test(error.what));
    // The same component as two elements is two drawings, each with its own record.
    const Two = () => <Frame><Label text="twice" /><g><Label text="twice" /></g></Frame>;
    assert.equal(asText(<Two />).text, fromPage(<Two />));
  });
});
