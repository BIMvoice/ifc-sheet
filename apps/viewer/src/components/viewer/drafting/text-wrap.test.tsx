/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * #978 in the app: a text wraps in a width. Dragging its width handle sets the width (snaps off), one Undo puts it back, a
 * double-click on the handle takes it off; the TEXT tool takes a box dragged on the drawing; the properties card has the width
 * and, once there is one, Justified; the drawing sets a justified line word by word, where the engine's line breaker puts them.
 */

import '@/test/setup-dom.js';
import { act, useRef } from 'react';
import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { textBlock as engineTextBlock, wrapWidthOf } from '@bimvoice/ifcsheet';
import { cleanup, click, render } from '@/test/render.js';
import { entityBounds } from '@/drafting/annotation';
import { clearDraftHistory, newDraft, undoDrafts } from '@/drafting/draft-store';
import { gripsOf } from '@/drafting/grips';
import { SnapIndex } from '@/drafting/snaps';
import type { ReferenceSet } from '@/drafting/references';
import { attachDraftingView, cancelCommand, runningCommand, startDraftCommand, useDraftingSession } from '@/drafting/session';
import { lookOf } from '@/drafting/styles';
import type { AnnotationShape, DraftEntity, DraftShape } from '@/drafting/types';
import { paperUnitOf, styleBook } from '@/project/drafting-standards';
import { resetProject, useProjectStore } from '@/project/project-store';
import type { ProjectView } from '@/project/types';
import { AnnotationGraphics } from './AnnotationGraphics';
import { AnnotationStyleFields } from './AnnotationStyleFields';
import { DraftingView } from './DraftingView';
import { SelectionBar } from './SelectionBar';
import { useDraftingPointer } from './useDraftingPointer';
import { useSheetDrafting } from '../sheets/useSheetDrafting';

type Text = Extract<AnnotationShape, { type: 'text' }>;
const WORDS = 'The walls of the ground floor are rendered in lime plaster, painted white, with a plinth of stone.';
const TEXT: Text = { type: 'text', p: { x: 1, y: 2 }, text: WORDS, height: 0.25, rotation: 0 };
/** 100 px to the metre, the drawing's y down the screen (a plan). */
const T = { scale: 100, x: 0, y: 0 };
let id = '';
const draft = (): DraftEntity => useProjectStore.getState().drafts.find((d) => d.id === id)!;
const text = () => draft().shape as Text;

function put(shape: Text, params: DraftEntity['params'] = {}, viewId = 'v'): void {
  const d = newDraft(viewId, '0', shape, params);
  id = d.id;
  useProjectStore.setState({ drafts: [d] });
  clearDraftHistory();
}

function fire(el: Element, type: string, x: number, y: number): void {
  act(() => {
    el.dispatchEvent(new window.MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 0 }));
  });
}

/** A model line whose end point lies right where the handle is let go: a grip that snapped would land on it. */
const MODEL_LINE: DraftShape = { type: 'line', a: { x: 4.03, y: 2.2 }, b: { x: 4.03, y: 9 } };
const REFERENCES: ReferenceSet = { shapes: [MODEL_LINE], owners: [1], index: new SnapIndex([MODEL_LINE]) };

function Harness({ free = true }: { free?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const entity = useProjectStore((s) => s.drafts.find((d) => d.id === id));
  const grips = entity ? gripsOf(entity.id, entity.shape, undefined, free) : [];
  const { state, handlers } = useDraftingPointer({ containerRef: ref, transform: T, setTransform: () => {}, axis: 'down', entityShapes: [], references: REFERENCES, grips });
  return <div ref={ref} data-testid="surface" {...handlers}><output data-testid="carried">{state.gripDrag ? state.gripDrag.grip.key : 'none'}</output></div>;
}

/** The texts the drawing writes for the entity: each run, its x on the screen and its anchor. */
function drawn(): { text: string; x: number; anchor: string | null; length: string | null }[] {
  const d = draft();
  const ui = render(<svg><AnnotationGraphics shape={d.shape as AnnotationShape} color="#000" selected={false} transform={T} axis="down" extraPatterns={[]} look={lookOf(styleBook(), d.params)} /></svg>);
  const out = [...ui.querySelectorAll('text')].map((t) => ({ text: t.textContent ?? '', x: Number(t.getAttribute('x')), anchor: t.getAttribute('text-anchor'), length: t.getAttribute('textLength') }));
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

function Card() {
  const entity = useProjectStore((s) => s.drafts.find((d) => d.id === id))!;
  return <AnnotationStyleFields entity={entity} shape={entity.shape as AnnotationShape} />;
}

function Bar() {
  const entity = useProjectStore((s) => s.drafts.find((d) => d.id === id))!;
  return <SelectionBar entity={entity} transform={T} axis="down" editing={false} onEditingChange={() => {}} areaWidth={800} />;
}

beforeEach(() => {
  resetProject();
  cancelCommand();
  useDraftingSession.setState({ ortho: false, orthoHeld: false, snap: true, selection: new Set() });
});
afterEach(() => {
  cleanup();
  cancelCommand();
});

describe('the width handle of a text (#978)', () => {
  it('a text written by hand has one; a tag does not', () => {
    put(TEXT);
    assert.deepEqual(gripsOf(id, text(), undefined, true).map((g) => g.key), ['p', 'width']);
    assert.deepEqual(gripsOf(id, text()).map((g) => g.key), ['p']);
  });

  it('dragged, wraps the text in the width from its left edge to where it was let go, without snapping, in one undo step', () => {
    put(TEXT);
    const before = draft();
    const handle = gripsOf(id, text(), undefined, true)[1].at;
    const ui = render(<Harness />);
    const surface = ui.querySelector('[data-testid=surface]')!;
    fire(surface, 'pointerdown', handle.x * 100, handle.y * 100);
    fire(surface, 'pointermove', 300, 240);
    fire(surface, 'pointermove', 400, 240);
    fire(surface, 'pointerup', 400, 240);
    // From x = 1 to x = 4: 3 m, not the 3.03 m the model line's end would give.
    assert.equal(text().width, 3);
    assert.deepEqual(text().p, TEXT.p);
    const tall = (b: ReturnType<typeof entityBounds>) => b.max.y - b.min.y;
    assert.ok(tall(entityBounds(text())) > tall(entityBounds(TEXT)) + 0.25, 'it now runs over several lines');
    undoDrafts();
    assert.deepEqual(draft(), before);
  });

  it('a click on it picks nothing up, so a double-click changes nothing before it takes the width off', () => {
    put({ ...TEXT, width: 3 });
    const handle = gripsOf(id, text(), undefined, true)[1].at;
    const ui = render(<Harness />);
    const surface = ui.querySelector('[data-testid=surface]')!;
    fire(surface, 'pointerdown', handle.x * 100, handle.y * 100);
    fire(surface, 'pointerup', handle.x * 100, handle.y * 100);
    assert.equal(ui.querySelector('[data-testid=carried]')!.textContent, 'none');
    fire(surface, 'pointermove', 700, 500);
    fire(surface, 'pointerdown', 700, 500);
    assert.equal(text().width, 3);
  });

  it('a double-click on it in the drafting view takes the width off, the left edge staying; one undo puts it back', () => {
    const plan = { id: 'p', kind: 'plan', name: 'Ground', createdAt: 0, level: { name: 'Ground', elevation: 0, storeyGlobalIds: [] }, cutHeight: 1.2 } satisfies ProjectView;
    useProjectStore.setState({ views: [plan] });
    put({ ...TEXT, width: 3 }, {}, 'p');
    const ui = render(<DraftingView view={plan} />);
    act(() => useDraftingSession.setState({ selection: new Set([id]) }));
    const grip = ui.querySelector('[data-grip=width]');
    assert.ok(grip, 'the width handle is drawn on the selected text');
    const [x, y] = [Number(grip.getAttribute('x')) + 4, Number(grip.getAttribute('y')) + 4];
    act(() => { ui.querySelector('[data-drafting-canvas]')!.dispatchEvent(new window.MouseEvent('dblclick', { bubbles: true, clientX: x, clientY: y })); });
    assert.equal(text().width, undefined);
    assert.equal(entityBounds(text()).min.x, entityBounds({ ...TEXT, width: 3 }).min.x);
    undoDrafts();
    assert.equal(text().width, 3);
  });
});

describe('the TEXT tool takes a box (#978)', () => {
  const start = () => {
    attachDraftingView('v', 'down', () => []);
    act(() => { startDraftCommand('text'); });
  };

  it('a press dragged into a box: the text wraps in its width, its first line under the box top', () => {
    start();
    const ui = render(<Harness free={false} />);
    const surface = ui.querySelector('[data-testid=surface]')!;
    fire(surface, 'pointerdown', 500, 300);
    fire(surface, 'pointermove', 300, 500);
    fire(surface, 'pointerup', 100, 600);
    act(() => { runningCommand()?.onText?.(WORDS); });
    const [made] = useProjectStore.getState().drafts;
    assert.ok(made && made.shape.type === 'text');
    id = made.id;
    assert.equal(text().width, 4);
    const b = entityBounds(text());
    assert.ok(Math.abs(b.min.x - 1) < 1e-9 && Math.abs(b.max.x - 5) < 1e-9, 'from the left side of the box to its right');
    assert.ok(Math.abs(b.min.y - 3) < 1e-9, 'its top is the top of the box on the screen');
    undoDrafts();
    assert.equal(useProjectStore.getState().drafts.length, 0, 'one undo step');
  });

  it('on a sheet too: a press dragged on the paper is the box', () => {
    let sheet: ReturnType<typeof useSheetDrafting> | null = null;
    function OnPaper() {
      sheet = useSheetDrafting('s', { x: 0, y: 0, k: 1 }, []);
      return null;
    }
    render(<OnPaper />);
    act(() => { startDraftCommand('text'); });
    act(() => { sheet!.down({ x: 10, y: 20 }, false); });
    act(() => { sheet!.up({ x: 70, y: 40 }); });
    act(() => { runningCommand()?.onText?.(WORDS); });
    const made = useProjectStore.getState().drafts.at(-1)!;
    assert.equal(made.viewId, 's');
    assert.equal((made.shape as Text).width, 60);
    assert.equal((made.shape as Text).p.x, 10);
  });

  it('a click, or a box narrower than a text height, is a text without a width', () => {
    for (const to of [500, 510]) {
      start();
      const ui = render(<Harness free={false} />);
      const surface = ui.querySelector('[data-testid=surface]')!;
      fire(surface, 'pointerdown', 500, 300);
      fire(surface, 'pointerup', to, 310);
      act(() => { runningCommand()?.onText?.('Hall'); });
      const made = useProjectStore.getState().drafts.at(-1)!;
      assert.equal((made.shape as Text).width, undefined);
      assert.deepEqual((made.shape as Text).p, { x: 5, y: 3 });
      cleanup();
    }
  });
});

describe('the width and Justified in the properties card and the bar (#978)', () => {
  it('the card wraps the text in a width in paper millimetres, offers Justified once it has one, and takes the width off', () => {
    put(TEXT);
    const ui = render(<Card />);
    const set = [...ui.querySelectorAll('[role="radiogroup"]')].find((x) => x.getAttribute('aria-label') === 'Alignment')!;
    assert.equal([...set.querySelectorAll('label')].some((l) => l.textContent === 'Justified'), false, 'nothing to justify without a width');
    const field = ui.querySelector<HTMLInputElement>('input[aria-label="Width (mm)"]')!;
    act(() => { field.value = '30'; field.dispatchEvent(new window.FocusEvent('focusout', { bubbles: true })); });
    assert.ok(Math.abs((text().width ?? 0) - 30 * paperUnitOf('v')) < 1e-12);
    click(segment(ui, 'Alignment', 'Justified'));
    assert.equal(draft().params['o.align'], 'justify');
    assert.equal(text().align, undefined, 'a justified text is held by its left');
    click(button(ui, 'No width'));
    assert.equal(text().width, undefined);
    undoDrafts();
    assert.ok(text().width !== undefined, 'one undo puts the width back');
  });

  it('the bar over a text with a width has Justified too', () => {
    put({ ...TEXT, width: 3 });
    click(button(render(<Bar />), 'Alignment: Justified'));
    assert.equal(draft().params['o.align'], 'justify');
  });
});

describe('the drawing of a text with a width (#978)', () => {
  it('sets each wrapped line where the line breaker puts it, at the width it measured', () => {
    put({ ...TEXT, width: 3 });
    const block = engineTextBlock(WORDS, 25, undefined, styleBook().textStyles[0], undefined, { width: wrapWidthOf(text()) });
    const runs = drawn();
    assert.deepEqual(runs.map((r) => r.text), block.lines.map((l) => l.text));
    runs.forEach((r, i) => {
      assert.equal(r.anchor, 'start');
      assert.equal(r.x, 100);
      assert.ok(Math.abs(Number(r.length) - (block.lines[i].w ?? 0)) < 1e-9);
    });
  });

  it('sets a justified line word by word, from the left edge to the right edge of the box, its last line as it is', () => {
    put({ ...TEXT, width: 3 }, { 'o.align': 'justify' });
    const runs = drawn();
    const lines = engineTextBlock(WORDS, 25, undefined, styleBook().textStyles[0], undefined, { width: 12, align: 'justify' }).lines;
    assert.ok(runs.length > lines.length, 'more runs than lines: the words of a spread line');
    assert.deepEqual(runs[0], { text: 'The', x: 100, anchor: 'start', length: String(lines[0].words?.[0].w) });
    const end = runs.find((r) => r.anchor === 'end');
    assert.equal(end?.x, 400);
    assert.equal(runs.at(-1)?.text, lines.at(-1)?.text);
    assert.equal(runs.at(-1)?.anchor, 'start');
  });
});
