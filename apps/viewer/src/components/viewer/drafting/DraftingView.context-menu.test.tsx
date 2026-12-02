/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * #983 in the real drafting view: a right click on the drawing opens a menu at the pointer with
 * "Repeat <last tool>" first; during a tool it finishes the tool as Enter does and places no point
 * (or opens the menu when the person chose that); the context-menu key, Shift+F10 and a long press
 * open it too, Escape and a click outside close it, and the browser's own menu stays on text fields.
 */
import '@/test/setup-dom.js';
import { act } from 'react';
import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { advance, cleanup, click, press, render } from '@/test/render.js';
import { resetProject, useProjectStore } from '@/project/project-store';
import { clearDraftHistory } from '@/drafting/draft-store';
import { cancelCommand, clickDrawing, pressEnter, pressEscape, runningCommand, startDraftCommand, useDraftingSession } from '@/drafting/session';
import { setRightClickMode } from '@/drafting/right-click-pref';
import type { ProjectView } from '@/project/types';
import { DraftingView } from './DraftingView.js';
import { LONG_PRESS_MS } from './DrawingContextMenu.js';

const plan = { id: 'p', kind: 'plan', name: 'Ground', createdAt: 0, level: { name: 'Ground', elevation: 0, storeyGlobalIds: [] }, cutHeight: 1.2 } satisfies ProjectView;
const at = (x: number, y: number) => clickDrawing({ x, y }, 0.05, false);
const drafts = () => useProjectStore.getState().drafts;
const canvas = (ui: HTMLElement) => ui.querySelector<HTMLElement>('[data-drafting-canvas]')!;
const menu = () => document.body.querySelector<HTMLElement>('[role="menu"]');
const items = () => [...(menu()?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [])];
const names = () => items().map((i) => i.textContent);

function fire(target: Element, type: string, init: MouseEventInit & { pointerType?: string } = {}): MouseEvent {
  const event = new window.MouseEvent(type, { bubbles: true, cancelable: true, clientX: 10, clientY: 10, ...init });
  if (init.pointerType) Object.defineProperty(event, 'pointerType', { value: init.pointerType });
  act(() => { target.dispatchEvent(event); });
  return event;
}
const rightClick = (target: Element, x = 120, y = 80) => {
  fire(target, 'pointerdown', { button: 2, clientX: x, clientY: y });
  const context = fire(target, 'contextmenu', { button: 2, clientX: x, clientY: y });
  fire(target, 'pointerup', { button: 2, clientX: x, clientY: y });
  return context;
};

/** A dimension drawn and ended with Escape: the case of the issue. */
function endDimensionByAccident(): void {
  act(() => { startDraftCommand('dimaligned'); });
  act(() => { pressEscape(); });
}

beforeEach(() => {
  cancelCommand();
  resetProject();
  clearDraftHistory();
  setRightClickMode('finish');
  useProjectStore.setState({ views: [plan] });
  useDraftingSession.setState({ selection: new Set(), ortho: false, snap: true, history: [], lastCommandId: null, lastToolId: null, lastToolArgs: '' });
});
afterEach(() => {
  cleanup();
  cancelCommand();
  setRightClickMode('finish');
});

describe('right click on a drawing with nothing running (#983)', () => {
  it('opens the menu at the pointer with Repeat <last tool> first, and choosing it starts that tool', () => {
    const ui = render(<DraftingView view={plan} />);
    endDimensionByAccident();
    assert.equal(runningCommand(), null);
    const context = rightClick(canvas(ui), 120, 80);
    assert.equal(context.defaultPrevented, true, 'the browser menu is replaced');
    assert.ok(menu(), 'the menu is open');
    assert.equal(menu()!.style.left, '120px');
    assert.equal(menu()!.style.top, '80px');
    assert.equal(names()[0], 'Repeat Dimension');
    assert.equal(document.activeElement?.textContent, 'Repeat Dimension', 'the keyboard works at once');
    act(() => items()[0].click());
    assert.equal(menu(), null, 'choosing closes it');
    assert.equal(useDraftingSession.getState().commandId, 'dimaligned', 'the dimension tool runs again');
  });

  it('offers Repeat disabled when no tool has run, and does nothing when it is chosen', () => {
    const ui = render(<DraftingView view={plan} />);
    rightClick(canvas(ui));
    assert.equal(names()[0], 'Repeat last tool');
    assert.equal(items()[0].getAttribute('aria-disabled'), 'true');
    act(() => items()[0].click());
    assert.equal(useDraftingSession.getState().commandId, null);
  });

  it('keeps a modify action out of "last tool": Repeat still names the tool', () => {
    const ui = render(<DraftingView view={plan} />);
    act(() => { startDraftCommand('line'); at(0, 0); at(5, 0); pressEnter(); });
    useDraftingSession.setState({ selection: new Set([drafts()[0].id]) });
    act(() => { startDraftCommand('rotate'); });
    act(() => { pressEscape(); });
    rightClick(canvas(ui));
    assert.equal(names()[0], 'Repeat Line');
  });

  it('adds what the selection can do, with Delete, and Undo and Redo last', () => {
    const ui = render(<DraftingView view={plan} />);
    act(() => { startDraftCommand('line'); at(0, 0); at(5, 0); pressEnter(); });
    assert.equal(drafts().length, 1);
    rightClick(canvas(ui));
    assert.deepEqual(names(), ['Repeat Line', 'Undo drafting', 'Redo drafting'], 'nothing selected: no selection rows');
    click(document.body);
    act(() => { useDraftingSession.setState({ selection: new Set([drafts()[0].id]) }); });
    rightClick(canvas(ui));
    const shown = names();
    assert.equal(shown[0], 'Repeat Line');
    for (const wanted of ['Copy', 'Move', 'Rotate', 'Delete', 'Select similar', 'Match properties']) assert.ok(shown.includes(wanted), wanted);
    assert.deepEqual(shown.slice(-2), ['Undo drafting', 'Redo drafting']);
    act(() => items()[shown.indexOf('Delete')].click());
    assert.equal(drafts().length, 0, 'Delete erased the selection');
  });

  it('leaves the browser menu on a text field', () => {
    const ui = render(<DraftingView view={plan} />);
    const field = document.createElement('input');
    canvas(ui).appendChild(field);
    const context = fire(field, 'contextmenu', { button: 2 });
    assert.equal(context.defaultPrevented, false);
    assert.equal(menu(), null);
  });

  it('closes on Escape without ending anything else, and on a press outside', () => {
    const ui = render(<DraftingView view={plan} />);
    act(() => { startDraftCommand('line'); at(0, 0); at(5, 0); pressEnter(); });
    const selected = new Set([drafts()[0].id]);
    useDraftingSession.setState({ selection: selected });
    rightClick(canvas(ui));
    assert.ok(menu());
    press(items()[0], 'Escape');
    assert.equal(menu(), null, 'Escape closes the menu');
    assert.equal(useDraftingSession.getState().selection.size, 1, 'and does not clear the selection');
    rightClick(canvas(ui));
    assert.ok(menu());
    fire(document.body, 'pointerdown', { button: 0 });
    assert.equal(menu(), null, 'a press outside closes it');
  });

  it('moves between rows with the arrow keys, skipping the disabled one, and wraps', () => {
    const ui = render(<DraftingView view={plan} />);
    rightClick(canvas(ui));
    const focused = () => document.activeElement?.textContent;
    assert.equal(focused(), 'Undo drafting', 'the first live row has the focus; the disabled Repeat is skipped');
    press(document.activeElement!, 'ArrowDown');
    assert.equal(focused(), 'Redo drafting');
    press(document.activeElement!, 'ArrowDown');
    assert.equal(focused(), 'Undo drafting', 'it wraps');
    press(document.activeElement!, 'ArrowUp');
    assert.equal(focused(), 'Redo drafting');
  });
});

describe('right click while a tool runs (#983)', () => {
  it('finishes the tool as Enter does, places no point, and opens no menu', () => {
    const ui = render(<DraftingView view={plan} />);
    act(() => { startDraftCommand('polyline'); at(0, 0); at(5, 0); });
    const context = rightClick(canvas(ui), 300, 200);
    assert.equal(context.defaultPrevented, true);
    assert.equal(menu(), null, 'no menu');
    assert.equal(runningCommand(), null, 'the tool is finished');
    assert.equal(drafts().length, 1, 'the polyline was drawn');
    const shape = drafts()[0].shape;
    assert.equal(shape.type === 'polyline' ? shape.pts.length : -1, 2, 'with the two points placed, none added by the right click');
  });

  it('opens the menu instead, with how to end the tool, when the preference says so', () => {
    setRightClickMode('menu');
    const ui = render(<DraftingView view={plan} />);
    act(() => { startDraftCommand('polyline'); at(0, 0); at(5, 0); });
    rightClick(canvas(ui));
    assert.deepEqual(names(), ['Finish', 'Cancel']);
    assert.ok(runningCommand(), 'the tool still runs');
    act(() => items()[0].click());
    assert.equal(runningCommand(), null);
    assert.equal(drafts().length, 1, 'Finish keeps what is drawn');
  });
});

describe('the keyboard and touch (#983)', () => {
  it('opens on the context-menu key and on Shift+F10, and Escape closes it', () => {
    const ui = render(<DraftingView view={plan} />);
    endDimensionByAccident();
    press(window, 'ContextMenu');
    assert.ok(menu(), 'the context-menu key opens it');
    assert.equal(names()[0], 'Repeat Dimension');
    press(items()[0], 'Escape');
    assert.equal(menu(), null);
    press(window, 'F10', { shiftKey: true });
    assert.ok(menu(), 'Shift+F10 opens it');
    press(items()[0], 'Escape');
    assert.equal(menu(), null);
    assert.ok(canvas(ui));
  });

  it('opens with a long press on touch, and not with a short tap', async () => {
    const ui = render(<DraftingView view={plan} />);
    endDimensionByAccident();
    fire(canvas(ui), 'pointerdown', { button: 0, pointerType: 'touch', clientX: 50, clientY: 60 });
    fire(canvas(ui), 'pointerup', { button: 0, pointerType: 'touch', clientX: 50, clientY: 60 });
    await advance(LONG_PRESS_MS + 100);
    assert.equal(menu(), null, 'a tap is not a long press');
    fire(canvas(ui), 'pointerdown', { button: 0, pointerType: 'touch', clientX: 50, clientY: 60 });
    await advance(LONG_PRESS_MS + 100);
    assert.ok(menu(), 'a long press opens the menu');
    assert.equal(menu()!.style.left, '50px');
  });

  it('keeps Shift+Space for Done while a tool runs, and repeats the last tool with nothing running', () => {
    render(<DraftingView view={plan} />);
    endDimensionByAccident();
    press(document.body, ' ', { shiftKey: true });
    assert.equal(useDraftingSession.getState().commandId, 'dimaligned', 'Shift+Space repeats');
    act(() => { pressEscape(); startDraftCommand('polyline'); at(0, 0); at(5, 0); });
    press(document.body, ' ', { shiftKey: true });
    assert.equal(runningCommand(), null, 'while a tool runs it confirms, as Space does');
    assert.equal(drafts().length, 1);
  });
});
