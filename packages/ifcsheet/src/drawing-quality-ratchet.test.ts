/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/** The drawing-quality ratchet's verdicts (#994): a rise fails naming the sheet, kind and place; a fall asks for the update. */

import { describe, expect, it } from 'vitest';
import { compareQuality, mayRecord, qualityCounts, qualityMessage, QUALITY_UPDATE, QUALITY_UPDATE_RISE, sameQuality, type FaultPlace } from '../test-support/drawing-quality-ratchet.js';

const SHEETS = ['A-101', 'A-201', 'A-301'];
const cut: FaultPlace = { sheet: 'A-101', kind: 'text-over-cut', at: { x: 120.5, y: 88 }, message: 'The text "Bad" is over the outline of a cut face.' };
const leader: FaultPlace = { sheet: 'A-101', kind: 'long-leader', at: { x: 40, y: 61.2 }, message: 'The figure is 22 mm from its line.' };
const overlap: FaultPlace = { sheet: 'A-301', kind: 'text-over-text', at: { x: 300, y: 150 }, message: 'The text "1" is over the text "2".' };
const accepted = qualityCounts(SHEETS, [cut, leader, overlap]);

describe('the drawing-quality ratchet (#994)', () => {
  it('counts per sheet and kind, a clean sheet with nothing, kinds in the order of the check', () => {
    expect(accepted).toEqual({ 'A-101': { 'text-over-cut': 1, 'long-leader': 1 }, 'A-201': {}, 'A-301': { 'text-over-text': 1 } });
    expect(Object.keys(qualityCounts(SHEETS, [leader, cut])['A-101'])).toEqual(['text-over-cut', 'long-leader']);
  });

  it('says nothing when the counts are the accepted ones', () => {
    const diff = compareQuality(accepted, accepted, [cut, leader, overlap]);
    expect(sameQuality(diff)).toBe(true);
    expect(qualityMessage('model', diff)).toEqual([]);
  });

  it('a count that rises names the sheet, the kind and the place of each such fault, and the update refuses it', () => {
    const second: FaultPlace = { ...cut, at: { x: 200.25, y: 91 }, message: 'The text "WC" is over the outline of a cut face.' };
    const faults = [cut, second, leader, overlap];
    const diff = compareQuality(accepted, qualityCounts(SHEETS, faults), faults);
    expect(diff.rises.map((r) => [r.sheet, r.kind, r.accepted, r.now])).toEqual([['A-101', 'text-over-cut', 1, 2]]);
    const said = qualityMessage('model', diff).join('\n');
    expect(said).toContain('model: sheet A-101: text-over-cut rose from 1 to 2');
    expect(said).toContain('at 120.5, 88 mm: The text "Bad" is over the outline of a cut face.');
    expect(said).toContain('at 200.25, 91 mm: The text "WC" is over the outline of a cut face.');
    // The other kinds and sheets did not rise, so their faults are not listed.
    expect(said).not.toContain('22 mm from its line');
    expect(said).not.toContain('A-301');
    expect(said).toContain(QUALITY_UPDATE_RISE);
    expect(mayRecord(diff, true, false)).toBe(false);
    expect(mayRecord(diff, true, true)).toBe(true);
    // A baseline nobody recorded yet has nothing to rise over.
    expect(mayRecord(diff, false, false)).toBe(true);
  });

  it('a count that falls asks for the update command, and the update takes it', () => {
    const faults = [cut, overlap];
    const diff = compareQuality(accepted, qualityCounts(SHEETS, faults), faults);
    expect(diff.rises).toEqual([]);
    expect(diff.falls).toEqual([{ sheet: 'A-101', kind: 'long-leader', accepted: 1, now: 0 }]);
    const said = qualityMessage('model', diff).join('\n');
    expect(said).toContain('model: sheet A-101: long-leader fell from 1 to 0.');
    expect(said).toContain(`Run \`${QUALITY_UPDATE}\``);
    expect(said).not.toContain('ALLOW_RISE');
    expect(mayRecord(diff, true, false)).toBe(true);
  });

  it('a fall beside a rise still fails as a rise', () => {
    const moved: FaultPlace = { ...leader, sheet: 'A-201' };
    const faults = [cut, moved, overlap];
    const diff = compareQuality(accepted, qualityCounts(SHEETS, faults), faults);
    expect(diff.rises.map((r) => `${r.sheet} ${r.kind}`)).toEqual(['A-201 long-leader']);
    expect(diff.falls.map((f) => `${f.sheet} ${f.kind}`)).toEqual(['A-101 long-leader']);
    expect(qualityMessage('model', diff).join('\n')).not.toContain('Nothing got worse');
    expect(mayRecord(diff, true, false)).toBe(false);
  });

  it('a sheet that came or went is said: its faults count from zero, and a clean one only asks for the update', () => {
    const onNew: FaultPlace = { ...overlap, sheet: 'A-401' };
    const faults = [cut, leader, onNew];
    const diff = compareQuality(accepted, qualityCounts(['A-101', 'A-201', 'A-401'], faults), faults);
    expect(diff.sheetsAdded).toEqual(['A-401']);
    expect(diff.sheetsGone).toEqual(['A-301']);
    expect(diff.rises.map((r) => `${r.sheet} ${r.kind} ${r.accepted}->${r.now}`)).toEqual(['A-401 text-over-text 0->1']);
    expect(diff.falls.map((f) => `${f.sheet} ${f.kind} ${f.accepted}->${f.now}`)).toEqual(['A-301 text-over-text 1->0']);

    const clean = compareQuality(accepted, qualityCounts([...SHEETS, 'A-401'], [cut, leader, overlap]), [cut, leader, overlap]);
    expect(sameQuality(clean)).toBe(false);
    const said = qualityMessage('model', clean).join('\n');
    expect(said).toContain('sheets not in the baseline: A-401');
    expect(said).toContain(`Run \`${QUALITY_UPDATE}\``);
  });
});
