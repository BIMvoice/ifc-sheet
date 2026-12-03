/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * #975, #976, #1018: the dimension style editor sets the leader of a moved figure (straight, arc, none) and extension lines of a set
 * length; a dimension's own properties override the leader; the drawing follows. The geometry itself is the engine's
 * (`packages/ifcsheet/src/dimension-leaders.test.ts`).
 */
import '@/test/setup-dom.js';
import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { act } from 'react';
import { blur, cleanup, click, render } from '@/test/render.js';
import { clearDraftHistory, commitDrafts, newDraft } from '@/drafting/draft-store';
import { DEFAULT_DIM_STYLE, DEFAULT_TEXT_STYLE, lookOf } from '@/drafting/styles';
import type { AnnotationShape } from '@/drafting/types';
import { resetProject, useProjectStore } from '@/project/project-store';
import { AnnotationGraphics } from '../AnnotationGraphics.js';
import { AnnotationStyleFields } from '../AnnotationStyleFields.js';
import { DimStylesTab } from './StyleTabs.js';

const MOVED: AnnotationShape = { type: 'dimension', variant: 'aligned', a: { x: 0, y: 0 }, b: { x: 0.4, y: 0 }, at: { x: 0.2, y: 1 }, height: 0.25, textAt: { x: 0.6, y: 2.2 } };

beforeEach(() => {
  resetProject();
  useProjectStore.setState({ dimStyles: [{ ...DEFAULT_DIM_STYLE }], textStyles: [{ ...DEFAULT_TEXT_STYLE }] });
  clearDraftHistory();
});
afterEach(cleanup);

const standard = () => useProjectStore.getState().dimStyles!.find((s) => s.id === 'standard')!;
const radio = (ui: HTMLElement, group: string, value: string) => ui.querySelector<HTMLInputElement>(`[role="radiogroup"][aria-label="${group}"] input[value="${value}"]`)!;

/** The dimension as the drafting view draws it with the project's styles and its own overrides. */
function drawn(id: string): HTMLElement {
  const { drafts, textStyles, dimStyles } = useProjectStore.getState();
  const d = drafts.find((e) => e.id === id)!;
  return render(
    <svg>
      <AnnotationGraphics shape={d.shape as AnnotationShape} color="#000" selected={false} transform={{ scale: 50, x: 0, y: 0 }} axis="down"
        extraPatterns={[]} look={lookOf({ textStyles: textStyles ?? [], dimStyles: dimStyles ?? [] }, d.params)} paperUnit={0.1} />
    </svg>,
  );
}

describe('the dimension style editor (#975, #976, #1018)', () => {
  it('starts straight and from the object, as every style saved before', () => {
    const ui = render(<DimStylesTab />);
    assert.equal(radio(ui, 'Leader of a moved figure', 'straight').checked, true);
    assert.equal(radio(ui, 'Extension lines', 'gap').checked, true);
    assert.ok(ui.querySelector('input[aria-label="Extension gap (mm)"]'), 'the gap is set while the lines start from the object');
  });

  it('sets an arc leader on the style, and the drawing strokes it as one arc', () => {
    const ui = render(<DimStylesTab />);
    click(radio(ui, 'Leader of a moved figure', 'arc'));
    assert.equal(standard().figureLeader, 'arc');
    const d = newDraft('v', '0', MOVED);
    commitDrafts([d]);
    assert.equal(drawn(d.id).querySelectorAll('path[data-dxf-arc="true"]').length, 1);
  });

  it('a set length of extension line, as long as the overshoot until it is changed', () => {
    const ui = render(<DimStylesTab />);
    click(radio(ui, 'Extension lines', 'fixed'));
    assert.equal(standard().extMode, 'fixed');
    const length = ui.querySelector<HTMLInputElement>('input[aria-label="Length from dimension line (mm)"]');
    assert.ok(length, 'the length is set once the lines are of a set length');
    assert.equal(Number(length.value), DEFAULT_DIM_STYLE.extOver);
    assert.equal(ui.querySelector('input[aria-label="Extension gap (mm)"]'), null);
    act(() => { length.value = '3'; });
    blur(length);
    assert.equal(standard().extLength, 3);
  });
});

describe('a dimension overrides its style\'s leader (#975)', () => {
  it('none on one dimension draws it without a leader while its style keeps an arc', () => {
    useProjectStore.setState({ dimStyles: [{ ...DEFAULT_DIM_STYLE, figureLeader: 'arc' }] });
    const d = newDraft('v', '0', MOVED);
    commitDrafts([d]);
    const lines = (el: HTMLElement) => el.querySelector('path')!.getAttribute('d')!.split('M').length - 1;
    const before = drawn(d.id);
    assert.equal(before.querySelectorAll('path[data-dxf-arc="true"]').length, 1);
    const straightLines = lines(before);
    cleanup();

    const ui = render(<AnnotationStyleFields entity={useProjectStore.getState().drafts[0]} shape={MOVED} />);
    const select = ui.querySelector<HTMLSelectElement>('select[aria-label="Leader of a moved figure"]')!;
    assert.equal(select.value, 'arc', 'it shows the style\'s leader');
    act(() => {
      select.value = 'none';
      select.dispatchEvent(new window.Event('change', { bubbles: true }));
    });
    assert.equal(useProjectStore.getState().drafts[0].params['o.figureLeader'], 'none');
    assert.equal(standard().figureLeader, 'arc', 'the style is left as it was');
    cleanup();

    const after = drawn(d.id);
    assert.equal(after.querySelectorAll('path[data-dxf-arc="true"]').length, 0, 'no arc');
    assert.equal(lines(after), straightLines, 'and no straight leader in its place: the extension and dimension lines only');
  });
});
