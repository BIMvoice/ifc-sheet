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
 * Only React's generated ids are normalised (`useId` counts up across the page).
 */

import '@/test/setup-dom.js';
import { afterEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { act, Component, createContext, forwardRef, memo, useContext, useId, useMemo, useState, type ReactElement, type ReactNode } from 'react';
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

/** The paper's text read from the page, React's way. */
function fromPage(paper: ReactElement): string {
  const svg = mount(paper).querySelector<SVGSVGElement>('svg[data-sheet-id]');
  assert.ok(svg, 'the paper is in the page');
  return withoutGeneratedIds(sheetSvgText(svg, SHEET));
}

/** The paper's text written with no element in the page, `nodes` at a step; and how many steps it took. */
function asText(paper: ReactElement, nodes = 1_000_000): { text: string; steps: number } {
  const records = new PaperRecords();
  const host = mount(withoutElements(paper, records));
  if (records.needsReact !== null) throw new NeedsReact(records.needsReact);
  assert.equal(host.childNodes.length, 0, 'React put nothing in the page');
  const drawnBy = (element: object) => records.of(element);
  const svg = paperElement(drawnBy(paper)?.out, SHEET.id, drawnBy);
  assert.ok(svg, 'the paper is among what the components returned');
  const writer = new SvgTextWriter(svg.props.children, drawnBy);
  let steps = 1;
  while (!writer.step(nodes)) steps++;
  return { text: withoutGeneratedIds(documentAround(svg.props, SHEET, writer.text())), steps };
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
});
