/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
// The rules of the "What's new" log, on the shapes of real merged pull requests (numbers are this repository's).
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { TITLE_OVERRIDES, buildChanges, categorise, groupByWeek, isoWeek, plainTitle, shouldInclude } from './whats-new.mjs';

const pr = (over) => ({ number: 1, title: 'x', mergedAt: '2026-12-01T10:00:00Z', author: 'petruconduraru', labels: [], files: ['apps/viewer/src/a.ts'], ...over });

const REAL = {
  dependabot: pr({ number: 859, author: 'app/dependabot', title: 'Bump @xyflow/react from 12.12.1 to 13.0.2', labels: ['dependencies'], files: ['apps/viewer/package.json', 'pnpm-lock.yaml'] }),
  testOnly: pr({ number: 1046, title: 'The fixture acceptance tests follow the shortest-name level rule', files: ['packages/ifcsheet/src/acceptance/m1.acceptance.test.ts', 'packages/ifcsheet/src/dimall/outline-gaps.models.test.ts'] }),
  ciOnly: pr({ number: 874, title: 'A clone without Rust gets an engine runtime built by CI', files: ['.github/workflows/prebuilt-wasm.yml', 'scripts/fetch-prebuilt-wasm.mjs', 'AGENTS.md'] }),
  docsOnly: pr({ number: 600, title: 'The CLI guide lists every command', files: ['docs/guide/ifcsheet-cli.md', 'README.md'] }),
  fix: pr({ number: 1039, title: 'A door in a curtain wall is drawn in the curtain wall on a plan, not metres outside the building', files: ['.changeset/curtain-wall-door-in-wall.md', 'apps/viewer/src/a.ts', 'packages/ifcsheet/src/b.ts'] }),
  mcp: pr({ number: 947, title: 'MCP prints a book: ifcsheet_export_pdf takes book', files: ['.changeset/x.md', 'docs/guide/ifcsheet-mcp.md', 'packages/ifcsheet/src/cli-commands/pdf.ts', 'packages/mcp/src/tools/pdf.ts'] }),
  drawing: pr({ number: 917, title: 'A plan draws the wall over an opening dashed, not as solid lines across the room', files: ['.changeset/x.md', 'packages/drawing-2d/src/a.ts', 'packages/ifcsheet/src/b.ts'] }),
  feature: pr({ number: 1007, title: 'Install IfcSheet and use it offline (#993)', files: ['apps/viewer/src/offline/sw.ts', 'apps/viewer/src/i18n/catalogues/offline.en.ts'] }),
};

describe('shouldInclude', () => {
  it('leaves out a Dependabot bump (#859)', () => assert.equal(shouldInclude(REAL.dependabot).include, false));
  it('leaves out a bump titled as one, whoever opened it (#845-style)', () => assert.equal(shouldInclude(pr({ title: 'Bump the npm minor and patch group (10 updates)' })).include, false));
  it('leaves out a test-only pull request (#1046)', () => assert.equal(shouldInclude(REAL.testOnly).include, false));
  it('leaves out a CI-only one (#874)', () => assert.equal(shouldInclude(REAL.ciOnly).include, false));
  it('leaves out a docs-only one', () => assert.equal(shouldInclude(REAL.docsOnly).include, false));
  it('keeps one that changes product source next to a changeset and tests', () => {
    assert.equal(shouldInclude(pr({ files: ['.changeset/a.md', 'apps/viewer/src/x.test.ts', 'packages/ifcsheet/src/x.ts'] })).include, true);
    assert.equal(shouldInclude(REAL.fix).include, true);
  });
});

describe('categorise', () => {
  it('Fixed: a bug label, or a title that says it no longer goes wrong', () => {
    assert.equal(categorise(pr({ title: 'Plain title', labels: ['bug'] })), 'Fixed');
    assert.equal(categorise(pr({ title: 'Add a drawing on a new sheet no longer does nothing when the plan is on another sheet' })), 'Fixed');
    assert.equal(categorise(pr({ title: 'A louvred window on an elevation prints as an outline instead of a solid black rectangle' })), 'Fixed');
  });
  it('Engine/CLI: the title names MCP or the command line, or only engine entry points changed', () => {
    assert.equal(categorise(REAL.mcp), 'Engine/CLI');
    assert.equal(categorise(pr({ title: 'Plain', files: ['packages/mcp/src/a.ts', 'packages/cli/src/b.ts'] })), 'Engine/CLI');
  });
  it('New: words on screen changed (a catalogue file)', () => assert.equal(categorise(REAL.feature), 'New'));
  it('Drawings: the drawing code changed and no words did', () => assert.equal(categorise(REAL.drawing), 'Drawings'));
  it('New is the fallback', () => assert.equal(categorise(pr({ title: 'Plain', files: ['apps/viewer/src/lib/a.ts'] })), 'New'));
});

describe('weeks and rows', () => {
  it('an ISO week runs Monday to Sunday and a year boundary belongs to the Thursday year', () => {
    assert.deepEqual(isoWeek('2026-12-07T00:00:00Z'), { week: '2026-W50', monday: '2026-12-07' });
    assert.deepEqual(isoWeek('2026-12-06T23:59:00Z'), { week: '2026-W49', monday: '2026-11-30' });
    assert.equal(isoWeek('2027-01-01T00:00:00Z').week, '2026-W53');
  });
  it('builds newest-first rows since a date, leaving the excluded out', () => {
    const rows = buildChanges([REAL.dependabot, REAL.testOnly, REAL.fix, REAL.feature, pr({ number: 5, mergedAt: '2026-10-01T00:00:00Z' })], '2026-11-01');
    assert.deepEqual(rows.map((r) => r.number), [1039, 1007]);
    assert.deepEqual(Object.keys(rows[0]), ['number', 'date', 'title', 'category']);
  });
  it('groups by week, newest first, categories in the order New, Fixed, Drawings, Engine/CLI', () => {
    const weeks = groupByWeek([
      { number: 3, date: '2026-12-02', title: 'c', category: 'Engine/CLI' },
      { number: 2, date: '2026-12-01', title: 'b', category: 'Fixed' },
      { number: 1, date: '2026-11-25', title: 'a', category: 'New' },
      { number: 4, date: '2026-12-02', title: 'd', category: 'New' },
    ]);
    assert.deepEqual(weeks.map((w) => w.week), ['2026-W49', '2026-W48']);
    assert.deepEqual(weeks[0].items.map((i) => i.number), [4, 2, 3]);
  });
});

describe('plainTitle', () => {
  it('drops the internal issue tail a reader cannot use (#1051)', () => {
    assert.equal(plainTitle('A section draws in seconds (Refs #863)'), 'A section draws in seconds');
    assert.equal(plainTitle('Window pane is blank (Fixes #965)'), 'Window pane is blank');
    assert.equal(plainTitle('makeDraft (Refs #707, step 1c)'), 'makeDraft');
    assert.equal(plainTitle('Paint fills non-zero (#849)'), 'Paint fills non-zero');
    assert.equal(plainTitle('Level 3 (#2) of the roof stays'), 'Level 3 (#2) of the roof stays');
  });
});

describe('a title the log rewrites', () => {
  it('shows the override for its pull request and the plain title for the others', () => {
    const rows = buildChanges([pr({ number: 7, title: 'A named model draws (#7)' }), pr({ number: 8, title: 'Kept as it is (#8)' })], '2026-11-01', { 7: 'A model draws' });
    assert.deepEqual(rows.map((r) => [r.number, r.title]), [[8, 'Kept as it is'], [7, 'A model draws']]);
  });
  it('by default, the two merged titles that named a test model which is not public are described instead', () => {
    const rows = buildChanges([pr({ number: 825, title: 'the merged title' }), pr({ number: 820, title: 'the merged title' })], '2026-11-01');
    assert.deepEqual(rows.map((r) => r.title), [TITLE_OVERRIDES[825], TITLE_OVERRIDES[820]]);
    assert.ok(rows.every((r) => r.title !== 'the merged title'));
  });
});
