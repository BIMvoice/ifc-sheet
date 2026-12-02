/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Annotate the set on a plan that already carries its dimensions (#967), through the path `ifcsheet build --annotate` and the
 * app take, on AC20-FZK-Haus's ground floor and bloc-p4's: (a) a facade dimensioned by hand with the Dimension tool's points,
 * aligned and linear, chained, a string partly and a room; (b) DIMALL's own strings, one moved out 5 mm and one figure edited;
 * (c) the model reloaded with a wall moved 10 cm, an outer wall and a wall inside. Run again, no span is measured twice on the
 * same side and no dimension lies over another on its line; the hand work stays as it was.
 */

import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import type { AnnotateChoices } from '../annotate/choices.js';
import { annotateSetHeadless } from '../annotate/headless.js';
import { generateDefaultSet, type DefaultSet } from '../default-set.js';
import type { DraftEntity } from '../draft-types.js';
import { openModel, type OpenedModel } from '../headless.js';
import { byHand, doubledSpans, movedOut, onTop, stringOf } from './hand-dims.fixture.js';

const FZK = fileURLToPath(new URL('../../../../apps/viewer/src/test/__fixtures__/AC20-FZK-Haus.ifc', import.meta.url));
const BLOC = fileURLToPath(new URL('../../../../apps/viewer/public/samples/bloc-p4.ifc', import.meta.url));
const WASM = fileURLToPath(new URL('../../../wasm/pkg/ifc-lite_bg.wasm', import.meta.url));
const missing = !existsSync(WASM) ? 'wasm bundle not built: run `pnpm build:wasm:fetch`' : null;
if (missing) console.warn(`[ifcsheet] skipping the hand dimensions test (#967): ${missing}`);

const DIMALL: AnnotateChoices = { plan: ['dimall'], elevation: [], section: [] };
/** Paper millimetres at 1:100. */
const MM = 0.1;

interface Case {
  name: string;
  file: string;
  plan: string;
  /** An outer wall (all its parts) and a wall inside that meets a facade, by element id: what the reload moves 10 cm along x. */
  outer: number[];
  inner: number[];
}

const CASES: Case[] = [
  { name: 'AC20-FZK-Haus', file: FZK, plan: 'Erdgeschoss', outer: [31470], inner: [17040] },
  { name: 'bloc-p4', file: BLOC, plan: 'Parter', outer: [485, 528, 571, 614], inner: [959] },
];

/** `model` as it was before a reload that moved the walls `ids` 10 cm back along x. */
function withWallsMoved(model: OpenedModel, ids: readonly number[]): OpenedModel {
  const moved = new Set(ids);
  return {
    ...model,
    buildingMeshes: model.buildingMeshes.map((m) => {
      if (!moved.has(m.expressId)) return m;
      const positions = new Float32Array(m.positions);
      for (let i = 0; i < positions.length; i += 3) positions[i] -= 0.1;
      return { ...m, positions };
    }),
  };
}

describe.skipIf(missing !== null).each(CASES)('Annotate the set on a plan of $name that already has its dimensions (#967)', (c) => {
  let model: OpenedModel;
  let set: DefaultSet;
  let viewId: string;
  let fresh: DraftEntity[];
  let n = 0;
  const run = async (m: OpenedModel, existing: readonly DraftEntity[]) => {
    const done = await annotateSetHeadless({ model: m, set, choices: DIMALL, existing, viewIds: new Set([viewId]), newId: () => `n${++n}` });
    const dims = done.all.filter((d) => d.viewId === viewId && d.shape.type === 'dimension');
    return { dims, added: dims.filter((d) => !existing.some((e) => e.id === d.id)) };
  };
  const report = (what: string, dims: readonly DraftEntity[], added: readonly DraftEntity[]) => {
    const doubled = doubledSpans(dims, 15 * MM), over = onTop(dims, 0.5 * MM);
    console.log(`[#967] ${c.name} ${what}: ${dims.length} dimensions, ${added.length} added, ${doubled.length} doubled spans, ${over.length} on another's line`);
    if (process.env.DBG) console.log(JSON.stringify({ doubled, over, added: added.map((d) => d.params.dimAll) }, null, 1));
    return { doubled, over };
  };

  beforeAll(async () => {
    model = await openModel(new Uint8Array(readFileSync(c.file)));
    set = generateDefaultSet(model, { now: 0 })!;
    viewId = set.document.views.find((v) => v.kind === 'plan' && v.name === c.plan)!.id;
    fresh = (await run(model, [])).dims;
  }, 300_000);

  it('a fresh plan: no span twice; a second run adds nothing', async () => {
    const before = report('fresh', fresh, fresh);
    expect(before.doubled).toEqual([]);
    expect((await run(model, fresh)).added).toEqual([]);
  });

  it('(a) dimensions drawn by hand: a span they measure is not measured again, and they stay as drawn', async () => {
    const strings = [...new Set(fresh.map(stringOf))];
    const inner = strings.filter((s) => s.startsWith('inner:'));
    const side = (s: string) => s.slice(s.indexOf(':') + 1, s.indexOf('@'));
    // A facade's openings chained by hand, aligned, nearer the wall than DIMALL draws them; another side's overall length, linear,
    // where DIMALL draws it; a third side's first half by hand on DIMALL's own line; a room's clear width a little off its line.
    const a = inner[0];
    const b = strings.find((s) => s.startsWith('overall:') && side(s) !== side(a))!;
    const third = inner.find((s) => side(s) !== side(a) && side(s) !== side(b));
    const room = strings.find((s) => s.startsWith('room:'));
    const of = (s: string | undefined) => fresh.filter((d) => stringOf(d) === s);
    const half = of(third).slice(0, Math.ceil(of(third).length / 2));
    const hand = [
      ...of(a).map((d, i) => byHand(d, 'aligned', -6 * MM, `ha${i}`)),
      ...of(b).map((d, i) => byHand(d, 'linear', 0, `hb${i}`)),
      ...half.map((d, i) => byHand(d, 'aligned', 0, `hc${i}`)),
      ...of(room).slice(0, 1).map((d, i) => byHand(d, 'aligned', 2 * MM, `hr${i}`)),
    ];
    const after = await run(model, hand);
    const got = report('(a) hand', after.dims, after.added);
    expect(got.doubled).toEqual([]);
    expect(got.over).toEqual([]);
    expect(after.dims.filter((d) => d.id.startsWith('h'))).toEqual(hand);
    expect((await run(model, after.dims)).added).toEqual([]);
  });

  it('(b) its own strings moved out 5 mm and a figure edited: nothing is added', async () => {
    const strings = [...new Set(fresh.map(stringOf))];
    const moved = strings.find((s) => s.startsWith('inner:'));
    const edited = fresh.find((d) => stringOf(d).startsWith('overall:'))!;
    const existing = fresh.map((d) => (stringOf(d) === moved ? movedOut(d, 5 * MM) : d.id === edited.id ? { ...d, shape: { ...d.shape, text: '12,00 m' } as DraftEntity['shape'] } : d));
    const after = await run(model, existing);
    const got = report('(b) moved and edited', after.dims, after.added);
    expect(got.doubled).toEqual([]);
    expect(after.added).toEqual([]);
  });

  it.each(['outer', 'inner'] as const)('(c) the model reloaded with an %s wall moved 10 cm: no span twice, nothing drawn over what is there', async (which) => {
    const old = (await run(withWallsMoved(model, c[which]), [])).dims;
    const after = await run(model, old);
    const got = report(`(c) ${which} wall moved 10 cm`, after.dims, after.added);
    expect(got.doubled).toEqual([]);
    expect(got.over).toEqual([]);
    expect(after.dims.slice(0, old.length)).toEqual(old);
    expect((await run(model, after.dims)).added).toEqual([]);
  });
});
