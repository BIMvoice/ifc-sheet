/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * #977: aligning texts in the app. The style editors, the properties card and the bar over the selection set the alignment; a text
 * already drawn stays where it is and its insertion point moves along it, a tag keeps its point and its frame; one Undo takes it back.
 */

import '@/test/setup-dom.js';
import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { cleanup, click, press, render, type as typeInto } from '@/test/render.js';
import { entityBounds } from '@/drafting/annotation';
import { textCommand } from '@/drafting/commands/annotate';
import type { DraftContext } from '@/drafting/commands/types';
import { clearDraftHistory, newDraft, undoDrafts } from '@/drafting/draft-store';
import { gripsOf } from '@/drafting/grips';
import { lookOf } from '@/drafting/styles';
import type { AnnotationShape, DraftEntity, EntityShape } from '@/drafting/types';
import { setElementOverride, styleBook, updateTextStyle } from '@/project/drafting-standards';
import { resetProject, useProjectStore } from '@/project/project-store';
import { AnnotationGraphics } from './AnnotationGraphics';
import { AnnotationStyleFields } from './AnnotationStyleFields';
import { SelectionBar } from './SelectionBar';
import { DimStylesTab, TextStylesTab } from './standards/StyleTabs';

type Text = Extract<AnnotationShape, { type: 'text' }>;
const TEXT: Text = { type: 'text', p: { x: 1, y: 2 }, text: 'Kitchen\n03', height: 0.25, rotation: 0 };
const DIM: AnnotationShape = { type: 'dimension', variant: 'aligned', a: { x: 0, y: 0 }, b: { x: 4, y: 0 }, at: { x: 0, y: 1 }, height: 0.25 };
const T = { scale: 100, x: 0, y: 0 };
let id = '';
const draft = (): DraftEntity => useProjectStore.getState().drafts.find((d) => d.id === id)!;
const text = () => draft().shape as Text;

function put(shape: EntityShape, params: DraftEntity['params'] = {}): void {
  const d = newDraft('v', '0', shape, params);
  id = d.id;
  useProjectStore.setState({ drafts: [d] });
  clearDraftHistory();
}

function Bar({ editing = false }: { editing?: boolean }) {
  const entity = useProjectStore((s) => s.drafts.find((d) => d.id === id))!;
  return <SelectionBar entity={entity} transform={T} axis="down" editing={editing} onEditingChange={() => {}} areaWidth={800} />;
}

function Card() {
  const entity = useProjectStore((s) => s.drafts.find((d) => d.id === id))!;
  return <AnnotationStyleFields entity={entity} shape={entity.shape as AnnotationShape} />;
}

/** The texts the drawing writes for the entity: each line, its x on the screen and its anchor. */
function drawn(): { text: string; x: number; anchor: string | null }[] {
  const d = draft();
  const ui = render(<svg><AnnotationGraphics shape={d.shape as AnnotationShape} color="#000" selected={false} transform={T} axis="down" extraPatterns={[]} look={lookOf(styleBook(), d.params)} /></svg>);
  const out = [...ui.querySelectorAll('text')].map((t) => ({ text: t.textContent ?? '', x: Number(t.getAttribute('x')), anchor: t.getAttribute('text-anchor') }));
  cleanup();
  return out;
}

const button = (ui: ParentNode, label: string) => {
  const b = [...ui.querySelectorAll('button')].find((x) => x.getAttribute('aria-label') === label);
  assert.ok(b, `no button "${label}"`);
  return b;
};

const segment = (ui: ParentNode, group: string, label: string) => {
  const set = [...ui.querySelectorAll('[role="radiogroup"]')].find((x) => x.getAttribute('aria-label') === group);
  assert.ok(set, `no choice "${group}"`);
  const option = [...set.querySelectorAll('label')].find((x) => x.textContent === label)?.querySelector('input');
  assert.ok(option, `no "${label}" in "${group}"`);
  return option;
};

beforeEach(() => resetProject());
afterEach(() => cleanup());

describe('aligning a text from the bar over it (#977)', () => {
  it('centres its lines without moving it, moves its insertion point to the middle, and one Undo takes it back', () => {
    put(TEXT);
    const bounds = entityBounds(text());
    const before = draft();
    const ui = render(<Bar />);
    assert.equal(button(ui, 'Alignment: Left').getAttribute('aria-pressed'), 'true');
    click(button(ui, 'Alignment: Centre'));
    assert.equal(draft().params['o.align'], 'center');
    assert.equal(text().align, 'center');
    const now = entityBounds(text());
    assert.ok(Math.abs(now.min.x - bounds.min.x) < 1e-9 && Math.abs(now.max.x - bounds.max.x) < 1e-9, 'the block is where it was');
    assert.ok(Math.abs(text().p.x - (bounds.min.x + bounds.max.x) / 2) < 1e-9, 'the insertion point is its middle');
    assert.equal(text().p.y, TEXT.p.y);
    assert.deepEqual(gripsOf(id, text()).map((g) => g.at), [text().p]);
    assert.equal(button(ui, 'Alignment: Centre').getAttribute('aria-pressed'), 'true');
    cleanup();
    for (const line of drawn()) assert.deepEqual([line.anchor, line.x], ['middle', text().p.x * 100]);
    undoDrafts();
    assert.deepEqual(draft(), before);
    for (const line of drawn()) assert.deepEqual([line.anchor, line.x], ['start', 100]);
  });

  it('a centred text whose words change keeps its middle', () => {
    put(TEXT);
    setElementOverride(new Set([id]), 'align', 'center');
    const middle = text().p.x;
    const ui = render(<Bar editing />);
    typeInto(ui.querySelector<HTMLTextAreaElement>('textarea')!, 'A much longer name than before');
    press(ui.querySelector('textarea')!, 'Enter');
    const b = entityBounds(text());
    assert.equal(text().text, 'A much longer name than before');
    assert.ok(Math.abs((b.min.x + b.max.x) / 2 - middle) < 1e-9);
  });

  it('a tag keeps its point and its frame, and its lines are centred in it', () => {
    put({ ...TEXT, frame: 'box' }, { labelOf: 'G1', atype: 'tagall-room' });
    const bounds = entityBounds(text());
    click(button(render(<Bar />), 'Alignment: Centre'));
    assert.deepEqual(text(), { ...TEXT, frame: 'box' });
    assert.deepEqual(entityBounds(text()), bounds);
    cleanup();
    const middle = ((bounds.min.x + bounds.max.x) / 2) * 100;
    for (const line of drawn()) assert.ok(line.anchor === 'middle' && Math.abs(line.x - middle) < 1e-6);
  });

  it('a leader reads towards its line until it is aligned', () => {
    put({ type: 'leader', pts: [{ x: 0, y: 0 }, { x: -2, y: 0 }], text: 'A note\non two lines', height: 0.25 });
    assert.deepEqual(drawn().map((l) => l.anchor), ['end', 'end']);
    const ui = render(<Bar />);
    assert.equal(button(ui, 'Alignment: Right').getAttribute('aria-pressed'), 'true');
    click(button(ui, 'Alignment: Left'));
    cleanup();
    const lines = drawn();
    assert.deepEqual(lines.map((l) => l.anchor), ['start', 'start']);
    assert.ok(lines[0].x < -200, 'in the block left of the end of its line');
  });

  it('a figure of a dimension stands at either end of its line', () => {
    put(DIM);
    assert.deepEqual(drawn(), [{ text: '4.00', x: 200, anchor: 'middle' }]);
    click(button(render(<Bar />), 'Value along the line: Right'));
    cleanup();
    // 1.5 mm of paper in from the end, at 1:100.
    assert.deepEqual(drawn().map((l) => [l.anchor, Math.round(l.x * 1000) / 1000]), [['end', 385]]);
  });

  it('a radius has no alignment to set', () => {
    put({ type: 'radial', c: { x: 0, y: 0 }, r: 1, at: { x: 2, y: 0 }, diameter: false, height: 0.25 });
    assert.equal([...render(<Bar />).querySelectorAll('button')].some((b) => /Alignment|along the line/.test(b.getAttribute('aria-label') ?? '')), false);
  });
});

describe('the alignment in the properties card and the style editors (#977)', () => {
  it('the card sets the alignment of the element and resets it to the style, the text standing still', () => {
    put(TEXT);
    const ui = render(<Card />);
    click(segment(ui, 'Alignment', 'Right'));
    assert.equal(draft().params['o.align'], 'right');
    assert.equal(text().align, 'right');
    click(button(ui, 'Reset to style · Alignment'));
    assert.equal(draft().params['o.align'], undefined);
    assert.equal(text().align, undefined);
    assert.ok(Math.abs(text().p.x - TEXT.p.x) < 1e-9);
  });

  it('the card sets where the figure of a dimension stands', () => {
    put(DIM);
    click(segment(render(<Card />), 'Value along the line', 'Left'));
    assert.equal(draft().params['o.figureAlign'], 'left');
  });

  it('the text style editor aligns every text of the style, and Left leaves nothing in the style', () => {
    put(TEXT);
    const ui = render(<TextStylesTab />);
    click(segment(ui, 'Alignment', 'Centre'));
    assert.equal(useProjectStore.getState().textStyles?.find((s) => s.id === 'standard')?.align, 'center');
    assert.equal(text().align, 'center');
    click(segment(ui, 'Alignment', 'Left'));
    assert.equal(useProjectStore.getState().textStyles?.find((s) => s.id === 'standard')?.align, undefined);
    assert.equal(text().align, undefined);
    assert.ok(Math.abs(text().p.x - TEXT.p.x) < 1e-9);
  });

  it('the dimension style editor places the figures of the style', () => {
    put(DIM);
    click(segment(render(<DimStylesTab />), 'Value along the line', 'Left'));
    assert.equal(useProjectStore.getState().dimStyles?.find((s) => s.id === 'standard')?.figureAlign, 'left');
    cleanup();
    assert.deepEqual(drawn().map((l) => l.anchor), ['start']);
  });

  it('a text placed in a centred style is centred on the point clicked', () => {
    updateTextStyle('standard', { align: 'center' });
    const ctx = { viewId: 'v', layerId: '0', settings: { textHeight: 0.25, currentTextStyle: 'standard', currentDimStyle: 'standard' } } as unknown as DraftContext;
    const command = textCommand.create(ctx);
    command.onPoint?.({ x: 5, y: 5 });
    command.onText?.('Note');
    const [made] = useProjectStore.getState().drafts;
    assert.deepEqual((made.shape as Text).p, { x: 5, y: 5 });
    const b = entityBounds(made.shape);
    assert.ok(Math.abs((b.min.x + b.max.x) / 2 - 5) < 1e-9);
  });
});
