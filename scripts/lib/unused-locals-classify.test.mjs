#!/usr/bin/env node
/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Unit tests for classifyTscOutput, the branching check-unused-locals.mjs
 * uses to decide whether a non-zero tsc run is real violations, a genuine
 * compile error, or output its own parsing can't account for.
 *
 * The defect class pinned here (PR #2634 review): the original inline
 * version of this logic only checked for an unrecognised `TS####` diagnostic
 * when the recognised count was exactly zero. A run containing ONE correctly
 * parsed unused-locals diagnostic and ONE diagnostic in a shape the script
 * doesn't recognise skipped that check entirely — the unrecognised one
 * vanished with no trace, undercounted, no failure, no message. That is
 * exactly the "I couldn't parse this output" failure this check exists to
 * catch, just reached via a mixed run instead of a fully-unparseable one.
 *
 * Run: node --test scripts/lib/unused-locals-classify.test.mjs
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { CRASH_TAIL_LINES, classifyTscOutput, judgeTscFailure, syncExitShape, untrustworthyExitReason } from './unused-locals-classify.mjs';

test('a single recognised unused-locals diagnostic counts as a violation', () => {
  const output = "src/a.ts(1,1): error TS6133: 'x' is declared but its value is never read.\n";
  assert.deepEqual(classifyTscOutput(output), { kind: 'violations', count: 1 });
});

test('a genuine compile error is reported as does-not-compile, not silently zero', () => {
  const output = "src/a.ts(1,1): error TS2304: Cannot find name 'Foo'.\n";
  const result = classifyTscOutput(output);
  assert.equal(result.kind, 'does-not-compile');
});

test('output with no TS-shaped diagnostic at all is no-diagnostics', () => {
  assert.deepEqual(classifyTscOutput('some unrelated failure text\n'), { kind: 'no-diagnostics' });
});

test('a lone unrecognised TS#### diagnostic is unparseable', () => {
  // Not "error TS...:" and not one of the unused-locals codes.
  const output = "src/b.ts(4,3): warning TS6385: 'oldApi' is deprecated.\n";
  assert.deepEqual(classifyTscOutput(output), { kind: 'unparseable' });
});

// ---- The mixed-output gap from the review.

test('one recognised violation PLUS one unrecognised diagnostic is unparseable, not a silent count of 1', () => {
  const output = "src/a.ts(1,1): error TS6133: 'x' is declared but its value is never read.\n"
    + "src/b.ts(4,3): warning TS6385: 'oldApi' is deprecated.\n";
  assert.deepEqual(classifyTscOutput(output), { kind: 'unparseable' });
});

test('order does not matter: unrecognised diagnostic first, recognised one second', () => {
  const output = "src/b.ts(4,3): warning TS6385: 'oldApi' is deprecated.\n"
    + "src/a.ts(1,1): error TS6133: 'x' is declared but its value is never read.\n";
  assert.deepEqual(classifyTscOutput(output), { kind: 'unparseable' });
});

test('two recognised violations plus one unrecognised diagnostic is still unparseable', () => {
  const output = "src/a.ts(1,1): error TS6133: 'x' is declared but its value is never read.\n"
    + "src/a.ts(2,1): error TS6133: 'y' is declared but its value is never read.\n"
    + "src/b.ts(4,3): warning TS6385: 'oldApi' is deprecated.\n";
  assert.deepEqual(classifyTscOutput(output), { kind: 'unparseable' });
});

test('a recognised violation plus a genuine compile error is does-not-compile, count still reported', () => {
  const output = "src/a.ts(1,1): error TS6133: 'x' is declared but its value is never read.\n"
    + "src/c.ts(9,1): error TS2304: Cannot find name 'Bar'.\n";
  assert.deepEqual(classifyTscOutput(output), { kind: 'does-not-compile', count: 1 });
});

test('a genuine compile error does NOT mask an unrecognised diagnostic in the same run', () => {
  // The other-error branch used to be evaluated first, so a run mixing a real
  // compile error with a diagnostic the script cannot classify came back as
  // does-not-compile — a count reported as if the output had been fully
  // understood. Any leftover `TS####` must win.
  const output = "src/c.ts(9,1): error TS2304: Cannot find name 'Bar'.\n"
    + "src/b.ts(4,3): warning TS6385: 'oldApi' is deprecated.\n";
  assert.deepEqual(classifyTscOutput(output), { kind: 'unparseable' });
});

test('multiple recognised violations alone all count', () => {
  const output = "src/a.ts(1,1): error TS6133: 'x' is declared but its value is never read.\n"
    + "src/a.ts(2,1): error TS6192: All imports in import declaration are unused.\n";
  assert.deepEqual(classifyTscOutput(output), { kind: 'violations', count: 2 });
});

// ---- `TS####`-shaped text that is NOT a diagnostic (PR #2663 review).
//
// The generic "is there a diagnostic here at all" scan used to be a bare
// /TS\d{4}/ over the whole output, so any `TS####` sequence anywhere counted
// as a diagnostic — including one sitting inside a message or a file path.
// The identifier name quoted back by TS6133 is the everyday case: a variable
// named `TS1234` made its own perfectly-recognised diagnostic come back as
// `unparseable`, failing the whole gate with "this check's parsing is broken"
// over a correctly parsed violation. The strings below are verbatim output
// from the pinned TypeScript 6.0.3 under `--pretty false`.

test('an unused identifier whose NAME looks like a TS code is one violation, not unparseable', () => {
  // Verbatim tsc 6.0.3 output for `const TS1234 = 1;` under --noUnusedLocals.
  const output = "src/a.ts(2,9): error TS6133: 'TS1234' is declared but its value is never read.\n";
  assert.deepEqual(classifyTscOutput(output), { kind: 'violations', count: 1 });
});

test('a file PATH containing a TS code does not inflate the diagnostic count', () => {
  const output = "src/TS1234.ts(1,1): error TS6133: 'x' is declared but its value is never read.\n";
  assert.deepEqual(classifyTscOutput(output), { kind: 'violations', count: 1 });
});

test('a compile error quoting a TS code in its message is does-not-compile, not unparseable', () => {
  const output = 'src/a.ts(1,1): error TS2304: Cannot find name \'TS1234\'.\n';
  assert.deepEqual(classifyTscOutput(output), { kind: 'does-not-compile', count: 0 });
});

test('CONTROL: an unrecognised diagnostic is still unparseable when the run also quotes a code', () => {
  // The fix must not buy its accuracy by loosening the fail-loud branch: a
  // genuinely unclassifiable diagnostic still has to win, even when the
  // recognised diagnostic next to it carries TS-code-shaped message text.
  const output = "src/a.ts(2,9): error TS6133: 'TS1234' is declared but its value is never read.\n"
    + "src/b.ts(4,3): warning TS6385: 'oldApi' is deprecated.\n";
  assert.deepEqual(classifyTscOutput(output), { kind: 'unparseable' });
});

// ---- The truncated / killed-run gap (PR #2663 review).
//
// classifyTscOutput only ever sees TEXT. If the spawn itself was cut short —
// maxBuffer overflow (ENOBUFS) or the child killed (OOM, SIGKILL) — the text
// it receives is a *prefix* of what tsc actually printed, and a prefix of
// well-formed diagnostics parses perfectly. Reproduced in review: a child
// emitting 5000 diagnostics against a small maxBuffer yielded a confident
// { kind: 'violations', count: 97 }. Under `--update` that undercount is
// written into the baseline, permanently lowering the bar for every future
// run. So the exit itself has to be vetted before its output is trusted.

test('a normal tsc diagnostic exit is trusted', () => {
  assert.equal(untrustworthyExitReason({ status: 1, signal: null }), null);
});

test('tsc exit code 2 is also a normal diagnostic exit', () => {
  assert.equal(untrustworthyExitReason({ status: 2, signal: null }), null);
});

test('an ENOBUFS-truncated run is not trusted', () => {
  // The exact shape Node produces: code ENOBUFS, no exit status, SIGTERM.
  const reason = untrustworthyExitReason({ code: 'ENOBUFS', status: null, signal: 'SIGTERM' });
  assert.match(reason ?? '', /ENOBUFS/);
});

test('a SIGKILLed (OOM) run is not trusted even though it carries no error code', () => {
  const reason = untrustworthyExitReason({ status: null, signal: 'SIGKILL' });
  assert.match(reason ?? '', /SIGKILL/);
});

test('a spawn failure (missing binary) is not trusted', () => {
  const reason = untrustworthyExitReason({ code: 'ENOENT', status: null, signal: null });
  assert.match(reason ?? '', /ENOENT/);
});

test('an exit with no status and no signal at all is not trusted', () => {
  // Nothing here says tsc ran to completion, so its output cannot be assumed
  // to be a complete diagnostic list.
  assert.notEqual(untrustworthyExitReason({ status: null, signal: null }), null);
});

// ---- The async spawn shape (check-unused-locals runs packages in parallel).
//
// Real child processes, not hand-built objects: the point is that Node's
// async `execFile` rejection, mapped by syncExitShape, is vetted exactly as
// the `execFileSync` error was.

const execFileAsync = promisify(execFile);
const rejectionOf = (args, opts = {}) => execFileAsync(process.execPath, args, opts).then(
  () => assert.fail('expected the child to fail'),
  (err) => err,
);

test('async: a normal non-zero exit with output is trusted, and keeps its output', async () => {
  const err = syncExitShape(await rejectionOf(['-e', 'console.log("diag"); process.exit(2)']));
  assert.equal(err.status, 2);
  assert.equal(untrustworthyExitReason(err), null);
  assert.match(err.stdout, /diag/);
});

test('async: a run cut short by maxBuffer is not trusted', async () => {
  const err = syncExitShape(await rejectionOf(['-e', 'process.stdout.write("x".repeat(100000))'], { maxBuffer: 1000 }));
  assert.notEqual(untrustworthyExitReason(err), null);
});

test('async: a killed run is not trusted', async () => {
  const err = syncExitShape(await rejectionOf(['-e', 'process.kill(process.pid, "SIGKILL")']));
  assert.match(untrustworthyExitReason(err) ?? '', /SIGKILL/);
});

test('async: a spawn failure is not trusted', async () => {
  const err = syncExitShape(await execFileAsync('definitely-not-a-binary-6a1f').then(
    () => assert.fail('expected the spawn to fail'),
    (e) => e,
  ));
  assert.match(untrustworthyExitReason(err) ?? '', /ENOENT/);
});

// ---- A tsc that ran out of memory or crashed is not a compile error (2026-12-22).
//
// On 2026-12-22 the viewer's tsc aborted at Node's default heap (SIGABRT, behind pnpm's plain exit 1) and the check
// called apps/viewer "does not compile standalone". Each fake tsc below is a real child process, run the way the
// check runs tsc, and its failure goes through the same steps as in check-unused-locals.mjs.

const GC_TAIL = [
  '<--- Last few GCs --->',
  '[1726:0x75344] 118027 ms: Mark-Compact 4032.4 (4131.8) -> 4017.0 (4132.3) MB, allocation failure; scavenge might not succeed',
  'FATAL ERROR: Reached heap limit Allocation failed - JavaScript heap out of memory',
].join('\n');

/** Run a fake tsc (a Node script) and judge its failure as the check does. */
async function judgeFake(script) {
  const err = syncExitShape(await rejectionOf(['-e', script]));
  return judgeTscFailure('apps/viewer', err, `${err.stdout ?? ''}${err.stderr ?? ''}`, err.stderr ?? '');
}
const says = (verdict, re) => assert.ok(verdict.kind === 'fatal' && re.test(verdict.lines.join('\n')), JSON.stringify(verdict));
const neverCompileError = (verdict) => assert.ok(!/does not compile/.test((verdict.lines ?? []).join('\n')), JSON.stringify(verdict));

test('fake tsc: one aborted by the heap says it ran out of memory or crashed, with the signal and its last stderr lines', async () => {
  const verdict = await judgeFake(`process.stderr.write(${JSON.stringify(`${GC_TAIL}\n`)}); process.kill(process.pid, 'SIGABRT')`);
  says(verdict, /tsc ran out of memory or crashed in apps\/viewer \(killed by SIGABRT, Node's heap ran out\)/);
  says(verdict, /FATAL ERROR: Reached heap limit/);
  neverCompileError(verdict);
});

test('fake tsc: the same abort behind pnpm exec (a plain exit 1) still names the signal', async () => {
  const pnpm = `${GC_TAIL}\nundefined\n ERR_PNPM_RECURSIVE_EXEC_FIRST_FAIL  Command was killed with SIGABRT (Aborted): tsc --noEmit --noUnusedLocals --pretty false -p tsconfig.tests.json\n`;
  const verdict = await judgeFake(`process.stderr.write(${JSON.stringify(pnpm)}); process.exit(1)`);
  says(verdict, /ran out of memory or crashed in apps\/viewer \(killed by SIGABRT, Node's heap ran out\)/);
  says(verdict, /ERR_PNPM_RECURSIVE_EXEC_FIRST_FAIL/);
  neverCompileError(verdict);
});

test('fake tsc: a non-zero exit with no TS diagnostic at all is a crash, with its exit status', async () => {
  const verdict = await judgeFake(`process.stderr.write('Segmentation fault\\n'); process.exit(139)`);
  says(verdict, /ran out of memory or crashed in apps\/viewer \(exit 139, no TS diagnostic\)/);
  says(verdict, /Segmentation fault/);
  neverCompileError(verdict);
});

test('fake tsc: a killed run that printed diagnostics first is a crash, not a count', async () => {
  const out = "src/a.ts(1,7): error TS6133: 'x' is declared but its value is never read.\\n";
  const verdict = await judgeFake(`process.stdout.write("${out}"); process.stderr.write(' ERR_PNPM_RECURSIVE_EXEC_FIRST_FAIL  Command was killed with SIGKILL (Forced termination): tsc\\n'); process.exit(1)`);
  says(verdict, /killed by SIGKILL/);
});

test('fake tsc: only the last lines of a long crash are shown', async () => {
  const verdict = await judgeFake(`for (let i = 0; i < 100; i++) process.stderr.write('line ' + i + '\\n'); process.kill(process.pid, 'SIGABRT')`);
  says(verdict, /line 99/);
  assert.ok(!verdict.lines.some((l) => /line 50\b/.test(l)));
  assert.equal(verdict.lines.filter((l) => /^ {3}line \d+$/.test(l)).length, CRASH_TAIL_LINES);
});

test('fake tsc, CONTROL: a real compile error is still does-not-compile, and unused locals are still counted', async () => {
  const compile = await judgeFake(`process.stdout.write("src/a.ts(1,1): error TS2304: Cannot find name 'x'.\\n"); process.exit(2)`);
  assert.equal(compile.kind, 'does-not-compile');
  const unused = await judgeFake(`process.stdout.write("src/a.ts(1,7): error TS6133: 'x' is declared but its value is never read.\\nsrc/b.ts(2,7): error TS6133: 'y' is declared but its value is never read.\\n"); process.exit(2)`);
  assert.deepEqual(unused, { kind: 'measured', count: 2 });
});
