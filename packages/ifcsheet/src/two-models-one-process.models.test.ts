/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * A process that has drawn one model draws the next as fast as a fresh one. A long-running engine process (the MCP
 * server, a script driving `run`) opens model after model, so anything one model leaves behind that slows the next
 * one down reaches users.
 *
 * Why: on 2026-12-21 the set-fits-paper test drew bloc-p4 in 911 s after FZK-Haus in the same vitest worker, against
 * 5 s on its own. The cause was not the engine: the Mac had gone into its maintenance sleep (900 to 960 s at a time, by
 * its power log) in the middle of the run, which every stall matched. This stays as a tripwire, since a machine that
 * does not sleep (CI) would show a real slowdown here: the real built engine, in plain node outside the test runner,
 * bloc-p4 drawn alone and then after FZK-Haus in one process, the second no more than three times the first. It prints
 * both times and the process's peak memory, so a slow run comes with the numbers to read it by.
 */

import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const CLI = fileURLToPath(new URL('../dist/cli.js', import.meta.url));
const FZK = fileURLToPath(new URL('../../../apps/viewer/src/test/__fixtures__/AC20-FZK-Haus.ifc', import.meta.url));
const BLOC = fileURLToPath(new URL('../../../apps/viewer/public/samples/bloc-p4.ifc', import.meta.url));
const WASM = fileURLToPath(new URL('../../wasm/pkg/ifc-lite_bg.wasm', import.meta.url));
const missing = !existsSync(CLI)
  ? 'the package is not built (dist/cli.js)'
  : !existsSync(WASM)
    ? 'wasm bundle not built: run `pnpm build:wasm:fetch`'
    : [FZK, BLOC].find((f) => !existsSync(f)) ?? null;
if (missing) console.warn(`[ifcsheet] skipping the two-models-in-one-process test: ${missing}`);

interface Drawn { file: string; ms: number; code: number }
interface Run { drawn: Drawn[]; maxRssMb: number }

/** `check-drawings` on each file in turn, in one plain node process running the built engine's `run`. */
function inOneProcess(files: readonly string[]): Run {
  const script = `
    const { run } = await import(${JSON.stringify(CLI)});
    const io = { stdout: () => {}, stderr: () => {} };
    const drawn = [];
    for (const file of ${JSON.stringify(files)}) {
      const t = performance.now();
      const code = await run(['check-drawings', file, '--json'], io);
      drawn.push({ file, ms: Math.round(performance.now() - t), code });
    }
    process.stdout.write(JSON.stringify({ drawn, maxRssMb: Math.round(process.resourceUsage().maxRSS / 1024) }));
  `;
  const r = spawnSync(process.execPath, ['--input-type=module', '-e', script], { encoding: 'utf8', maxBuffer: 1 << 26 });
  expect(r.status, r.stderr.slice(-2000)).toBe(0);
  // The engine logs to stdout through console.log; the result is the last line written.
  const last = r.stdout.trim().split('\n').at(-1) ?? '';
  return JSON.parse(last) as Run;
}

describe.skipIf(missing !== null)('a process that has drawn one model draws the next as fast as a fresh one', () => {
  it('bloc-p4 after FZK-Haus takes no more than three times bloc-p4 alone', () => {
    const alone = inOneProcess([BLOC]);
    const after = inOneProcess([FZK, BLOC]);
    const solo = alone.drawn[0];
    const second = after.drawn[1];
    console.log(`[ifcsheet] bloc-p4 alone ${solo.ms} ms (peak ${alone.maxRssMb} MB); after FZK-Haus ${second.ms} ms (peak ${after.maxRssMb} MB)`);
    expect([solo.code, ...after.drawn.map((d) => d.code)]).toEqual([0, 0, 0]);
    expect(second.ms, `bloc-p4 took ${second.ms} ms after FZK-Haus, ${solo.ms} ms alone`).toBeLessThanOrEqual(3 * solo.ms);
  }, 600_000);
});
