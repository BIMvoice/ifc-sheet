/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * A set dimensioned on AC20-FZK-Haus and printed on a newer version of it, the same file with the inner wall `Wand-Int-ERDG-1` 30 cm
 * further along: the plan used to print the old figures (3.50, 3.37, 3.92, 3.61) over the moved wall. Real parser, real cut.
 */

import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import { generateDefaultSet, type DefaultSet } from '../default-set.js';
import type { DraftEntity } from '../draft-types.js';
import { openModel, type OpenedModel } from '../headless.js';
import { annotateSetHeadless, annotationsOf } from './headless.js';
import { renewedNote, withDimensionsOf } from './renew.js';

const FZK = fileURLToPath(new URL('../../../../apps/viewer/src/test/__fixtures__/AC20-FZK-Haus.ifc', import.meta.url));
const WASM = fileURLToPath(new URL('../../../wasm/pkg/ifc-lite_bg.wasm', import.meta.url));
const missing = !existsSync(FZK) ? 'AC20-FZK-Haus.ifc not found: run `pnpm fixtures`' : !existsSync(WASM) ? 'wasm bundle not built: run `pnpm build:wasm:fetch`' : null;
if (missing) console.warn(`[ifcsheet] skipping the dimensions of a newer model test: ${missing}`);

const DIMENSIONS = { plan: ['dimall'], elevation: [], section: ['dimall'] } as const;

describe.skipIf(missing !== null)('dimensions on a newer version of the model', () => {
  let was: OpenedModel, now: OpenedModel, set: DefaultSet;
  let drafts: DraftEntity[], fresh: DraftEntity[];
  const choices = { plan: [...DIMENSIONS.plan], elevation: [...DIMENSIONS.elevation], section: [...DIMENSIONS.section] };
  const figures = (list: readonly DraftEntity[]) => list.flatMap((d) => (d.shape.type === 'dimension' ? [`${d.viewId} ${Math.hypot(d.shape.b.x - d.shape.a.x, d.shape.b.y - d.shape.a.y).toFixed(2)}`] : [])).sort();

  beforeAll(async () => {
    const text = readFileSync(FZK, 'latin1');
    const line = text.split('\n').find((l) => l.startsWith('#18415= IFCCARTESIANPOINT'))!;
    const next = text.replace(line, line.replace('(3.8,', '(4.1,'));
    expect(next, 'the wall is moved in the file').not.toBe(text);
    was = await openModel(new Uint8Array(Buffer.from(text, 'latin1')));
    now = await openModel(new Uint8Array(Buffer.from(next, 'latin1')));
    set = generateDefaultSet(was, { now: 0 })!;
    drafts = (await annotateSetHeadless({ model: was, set, choices })).all;
    fresh = (await annotateSetHeadless({ model: now, set, choices })).all;
  }, 120_000);

  it('prints the figures a set dimensioned on the new version prints', async () => {
    expect(figures(drafts), 'the change shows in the dimensions').not.toEqual(figures(fresh));
    const { annotations, renewed } = await withDimensionsOf(now, set, annotationsOf(drafts, 'en'));
    expect(figures(annotations!.drafts)).toEqual(figures(fresh));
    expect(renewed.map((v) => v.name)).toEqual(['Erdgeschoss']);
  });

  it('counts the dimensions made by hand on a view it measured again: nobody checked those', async () => {
    const plan = drafts.find((d) => d.shape.type === 'dimension' && d.viewId === set.document.views.find((v) => v.name === 'Erdgeschoss')!.id)!;
    const byHand = { ...plan, id: 'by-hand', params: {} };
    const { annotations, renewed } = await withDimensionsOf(now, set, annotationsOf([...drafts, byHand], 'en'));
    expect(annotations!.drafts).toContainEqual(byHand);
    expect(renewed.map((v) => v.byHand)).toEqual([1]);
    expect(renewedNote(renewed[0])).toMatch(/take their place\. 1 dimension drawn, moved or typed over by hand was not checked\.$/);
  });

  it('leaves the set as it is on the version it was dimensioned on', async () => {
    const before = annotationsOf(drafts, 'en');
    const { annotations, renewed } = await withDimensionsOf(was, set, before);
    expect(annotations).toBe(before);
    expect(renewed).toEqual([]);
  });

  it('leaves a project drawn from several models as it is: the walls of the others are not in this one', async () => {
    const before = annotationsOf(drafts, 'en');
    expect((await withDimensionsOf(now, set, before, 2)).annotations).toBe(before);
  });
});
