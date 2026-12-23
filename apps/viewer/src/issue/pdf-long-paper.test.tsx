/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The issued PDF of a sheet on paper longer than 5080 mm, where jsPDF cuts a page: the page is the paper's size, read
 * back with pdf.js (which applies `/UserUnit`), and the title block at its right end is on it.
 */
import '@/test/setup-dom.js';
import { beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as jspdf from 'jspdf';
import { resetProject, useProjectStore } from '@/project/project-store';
import type { ProjectSheet } from '@/project/types';
import { openPdf } from '@/test/pdf-read.js';
import { captureSheets } from './capture.js';
import { buildIssuePdf } from './pdf-build.js';
import { pdfLabels, planFor } from './run.js';

const loadFont = async (url: string) => new Uint8Array(readFileSync(new URL(`../../public${url}`, import.meta.url)));
const MM = 72 / 25.4;

beforeEach(() => resetProject());

describe('the issued PDF of a paper longer than 5080 mm', () => {
  it('has a page of the paper\'s size, with the title block on it', async () => {
    const paper = { kind: 'custom', widthMm: 6000, heightMm: 900 };
    // A line drafted on the paper near its far end: a sheet with nothing on it is left out of an issue as empty.
    useProjectStore.setState({
      sheets: [{ id: 's', number: 'A-101', name: 'Long section', createdAt: 0, paper, orientation: 'landscape', viewports: [] } as unknown as ProjectSheet],
      draftLayers: [{ id: 'L1', name: 'Notes', color: '#000000', visible: true, locked: false, lineWeight: 0.35 }],
      drafts: [{ id: 'd1', viewId: 's', layerId: 'L1', shape: { type: 'line', a: { x: 5500, y: 450 }, b: { x: 5900, y: 450 } }, params: {} }],
    });
    const plan = planFor({ name: 'P01', date: '2026-10-19', listFirst: false });
    assert.equal(plan.sheets.length, 1, 'the long sheet is issued');
    const drawn = await captureSheets(plan.sheets.map((s) => s.sheet));
    assert.deepEqual(drawn.failed, []);
    const window = globalThis.window as unknown as { jspdf?: typeof jspdf };
    const prior = window.jspdf;
    window.jspdf = jspdf;
    let bytes: Uint8Array;
    try {
      bytes = await buildIssuePdf(plan, drawn.svgs, 'House', pdfLabels(), { loadFont });
    } finally {
      window.jspdf = prior;
    }
    const { pdf, close } = await openPdf(bytes);
    try {
      const page = await pdf.getPage(1);
      const view = page.getViewport({ scale: 1 });
      assert.ok(Math.abs(view.width - 6000 * MM) < 1, `width ${view.width}`);
      assert.ok(Math.abs(view.height - 900 * MM) < 1, `height ${view.height}`);
      const number = (await page.getTextContent()).items.find((i) => 'str' in i && i.str.includes('A-101'));
      assert.ok(number && 'transform' in number, 'the sheet number is on the page');
      const [x] = view.convertToViewportPoint(number.transform[4], number.transform[5]);
      assert.ok(x > 5000 * MM && x < view.width, `the sheet number is at ${x} of ${view.width}`);
    } finally { await close(); }
  });
});
