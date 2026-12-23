/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * With AutoCAD mode off there is no command line unless a step asks for it (#168), so a step that only typing can answer needs a
 * field on screen. AXIS's label and bubble size had none (#1123), then the underlay's known distance (2026-12-23): the prompt
 * asked for metres, typed keys went nowhere and Enter ended the tool.
 *
 * This goes through every registered drafting tool, on a plan with an underlay under it: it clicks the drawing a few times, and
 * presses each choice the tool's first step offers. A step that wants a typed value or text, is not moved on by a click and
 * shows nothing to answer it in (no command line, no field the tool brought, no choice to press) fails, naming the tool and its
 * prompt.
 */

import '@/test/setup-dom.js';
import { installLayout } from '@/test/dom-layout.js';
installLayout();
import { act } from 'react';
import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { cleanup, click, render } from '@/test/render.js';
import { useAutocadMode } from '@/lib/commands/autocad-mode';
import { attachDraftingView, cancelCommand, clickDrawing, runningCommand, startDraftCommand, useDraftingSession } from '@/drafting/session';
import { DRAFT_COMMANDS } from '@/drafting/commands/registry';
import { clearDraftHistory } from '@/drafting/draft-store';
import { resetProject, useProjectStore } from '@/project/project-store';
import { startDrawingSet } from '@/project/drawing-set-actions';
import { defaultViews } from '@/project/view-defaults';
import type { ModelExtent } from '@/project/drawing-set';
import { addUnderlay } from '@/underlay/underlay-actions';
import type { ProjectSheet } from '@/project/types';
import { InfoCard } from './InfoCard.js';
import { SteppedSheet } from './SteppedSheet.js';

const HOUSE: ModelExtent = { min: { x: 0, y: 0, z: 0 }, max: { x: 10, y: 6, z: 7 } };
/** Tools this plan cannot stand for, and why. */
const NOT_HERE: Record<string, string> = {
  labelall: 'its choices are the classes of the model in view, and this plan has no model',
};
const CLICKS = [{ x: 1, y: 1 }, { x: 5, y: 1 }, { x: 5, y: 4 }, { x: 2, y: 3 }, { x: 8, y: 5 }];

beforeEach(() => {
  cancelCommand();
  resetProject();
  clearDraftHistory();
  const levels = [{ name: 'Ground Floor', elevation: 0, storeyGlobalIds: ['L0'] }];
  useProjectStore.setState({ levels, views: defaultViews(levels) });
  startDrawingSet(null, HOUSE);
  useAutocadMode.setState({ on: false });
});
afterEach(() => {
  act(() => cancelCommand());
  cleanup();
});

/** The sheet as the Wall shows it while a tool runs: the drawing, and beside it the tool's own card with its fields (OFFSET's distance). */
function SheetWithToolCard({ sheet, focus }: { sheet: ProjectSheet; focus: string }) {
  const tool = useDraftingSession((s) => s.commandId);
  return (
    <>
      <SteppedSheet sheet={sheet} extent={HOUSE} proposals={[]} initialFocus={focus} onBack={() => {}} onStep={() => {}} />
      {tool ? <InfoCard tool={tool} onDone={() => {}} /> : null}
    </>
  );
}

/** The fields a value can be typed in: text and number inputs, and lists. */
const fieldsOf = (ui: HTMLElement): Element[] => [
  ...[...ui.querySelectorAll<HTMLInputElement>('input')].filter((i) => !['hidden', 'checkbox', 'radio', 'color', 'file', 'range', 'button'].includes(i.type)),
  ...ui.querySelectorAll('select'),
];

/**
 * Something on screen a typed answer can go in, or a choice that answers the step: the command line, a field the tool brought
 * with it (one not there while no tool runs, such as OFFSET's distance on its card), or a choice beside the prompt.
 */
function answerable(ui: HTMLElement, idle: ReadonlySet<Element>): boolean {
  if (ui.querySelector('textarea')) return true;
  if (fieldsOf(ui).some((f) => !idle.has(f))) return true;
  return choiceLabels(ui).length > 0;
}

/** The step now running wants a typed value, or typed text not written on the drawing. */
function wantsTyping(): boolean {
  const command = runningCommand();
  if (!command) return false;
  return Boolean(command.wantsValue?.()) || (Boolean(command.wantsText?.()) && !command.textAt?.());
}

const promptKey = () => useDraftingSession.getState().prompt?.key ?? null;
const DONE = ['Done', 'Cancel'];
const choiceLabels = (ui: HTMLElement): string[] =>
  [...ui.querySelectorAll('[data-tool-prompt] button')].map((b) => b.textContent?.trim() ?? '').filter((l) => l && !DONE.includes(l));
const choiceButton = (ui: HTMLElement, label: string) =>
  [...ui.querySelectorAll<HTMLButtonElement>('[data-tool-prompt] button')].find((b) => b.textContent?.trim() === label);

describe('every step only typing can answer has somewhere to type, with AutoCAD mode off', () => {
  it('no tool stops at a typed step with nothing to answer it in', () => {
    const sheet = useProjectStore.getState().sheets[1];
    const plan = useProjectStore.getState().views.find((v) => v.kind === 'plan')!;
    addUnderlay({ viewId: plan.id, name: 'scan.png', kind: 'image', href: 'data:image/png;base64,', widthPx: 1000, heightPx: 500, mPerPx: 0.01 });
    const ui = render(<SheetWithToolCard sheet={sheet} focus={plan.id} />);
    act(() => { attachDraftingView(plan.id, 'down', () => []); });

    const stuck: string[] = [];
    /** One click on the drawing; the step's prompt when it wanted typing, did not move on and had nothing to type in, else null. */
    const stuckAt = (p: { x: number; y: number }): string | null => {
      const key = promptKey();
      const typed = wantsTyping();
      const drafts = useProjectStore.getState().drafts;
      act(() => { clickDrawing(p, 0.01, false); });
      const unmoved = runningCommand() !== null && promptKey() === key && useProjectStore.getState().drafts === drafts;
      return typed && unmoved && !answerable(ui, idle) ? key : null;
    };
    // The fields on screen while no tool runs: a field counts as the tool's only if it was not there before the tool started.
    let idle: ReadonlySet<Element> = new Set();
    const restart = (id: string) => {
      act(() => cancelCommand());
      idle = new Set(fieldsOf(ui));
      act(() => { startDraftCommand(id); });
      return runningCommand() !== null;
    };
    let tried = 0;
    for (const def of DRAFT_COMMANDS) {
      if (def.run) continue; // does its work when named: no steps
      if (def.id in NOT_HERE) continue;
      if (!restart(def.id)) continue;
      tried++;
      // The drawing clicked, step after step.
      for (const p of CLICKS) {
        if (!runningCommand()) break;
        const key = stuckAt(p);
        if (key) {
          stuck.push(`${def.id}: ${key}`);
          break;
        }
      }
      // Each choice the first step offers (AXIS's Label… and Bubble size…), then the step it leads to.
      if (!restart(def.id)) continue;
      for (const label of choiceLabels(ui)) {
        if (!restart(def.id)) break;
        const choice = choiceButton(ui, label);
        if (!choice) continue;
        act(() => click(choice));
        if (!runningCommand()) continue;
        const key = stuckAt(CLICKS[0]);
        if (key) stuck.push(`${def.id} (${label}): ${key}`);
      }
    }
    act(() => cancelCommand());
    assert.ok(tried > 20, `the tools were started (${tried})`);
    assert.deepEqual(stuck, [], 'tools that stop at a typed step with nothing to type in');
  });
});
