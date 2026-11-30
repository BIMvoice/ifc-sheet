/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The app's built-in title block (the layout `TitleBlockGraphic` draws, fitted by `fitCell`) keeps a long value inside its cell, as the
 * engine's PDF does: the value's fit is given the cell's width, and every printed line is no wider than it.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { textWidthEm } from '@bimvoice/ifcsheet';
import { fitCell, standardTitleBlock, type TemplateText } from './title-block-template';

const LONG = 'Ground floor plan with a very long sheet name for the whole electrical installation, and a good deal more';

describe('the built-in title block in the app, a long value', () => {
  const values = standardTitleBlock((key) => key).items.filter((i): i is TemplateText => i.kind === 'text' && !i.muted);
  for (const item of values) {
    it(`stays in the cell of ${item.text}`, () => {
      assert.ok(item.fit && item.fit > 0, 'the cell gives its width to the fit');
      const fitted = fitCell(item, LONG);
      for (const line of fitted.lines) assert.ok(textWidthEm(line.text, item.bold) * fitted.size <= (item.fit as number) + 1e-6, `${line.text} at ${fitted.size}`);
    });
  }
});
