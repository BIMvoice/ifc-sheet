/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * What a command of the `ifcsheet` command line is (#144). Each command lives
 * in its own file under `cli-commands/` and is listed once in
 * `cli-commands/index.ts`; `run` in `cli.ts` and the help text are built from
 * that list, so a new command does not edit either.
 */

import { basename } from 'node:path';
import { fileDamageNote } from './file-damage.js';
import { NoIfcData, type OpenedModel } from './model.js';

/** Where a command writes its messages; defaults to the process streams. */
export interface CliIo {
  stdout: (text: string) => void;
  stderr: (text: string) => void;
}

/** Exit codes: 0 done, 1 the work failed, 2 the command line is wrong. */
export const EXIT = { ok: 0, failed: 1, usage: 2 } as const;

/**
 * Says on stderr why `command` failed on the model `file` (the path as typed) and returns the exit code. A file
 * with no IFC data is said in the app's words; no stack is printed either way.
 */
export function failedOn(command: string, file: string, error: unknown, io: CliIo): number {
  io.stderr(error instanceof NoIfcData
    ? `ifcsheet: ${new NoIfcData(file).message}\n`
    : `ifcsheet: ${command} of ${basename(file)} failed: ${(error as Error).message}\n`);
  return EXIT.failed;
}

/** Says on stderr that `file` (the path as typed) lost part of what it held. Every command that opens a model calls it, before anything else it says of the model. */
export function sayDamage(file: string, model: Pick<OpenedModel, 'damage'>, io: CliIo): void {
  if (model.damage) io.stderr(`ifcsheet: ${fileDamageNote(file, model.damage)}\n`);
}

/** The options `run` parses, as the command receives them. */
export interface CliValues {
  out?: string;
  dxf?: string;
  'dxf-layers'?: string;
  'dxf-units'?: string;
  'dxf-hatches'?: string;
  'label-preset'?: string;
  handover?: string;
  pattern?: string;
  name?: string;
  template?: string;
  project?: string;
  standard?: string;
  ids?: string;
  schedule?: string;
  system?: string;
  json?: boolean;
  csv?: boolean;
  detail?: boolean;
  locale?: string;
  'include-far-elements'?: boolean;
  pac?: boolean;
  annotate?: string;
  'fail-on'?: string;
  fix?: boolean;
  book?: string;
  status?: string;
  register?: boolean;
  'per-sheet'?: string;
  intervention?: string;
  'pac-mode'?: string;
  help?: boolean;
  version?: boolean;
}

export interface CliCommand {
  name: string;
  /** Where its line sits under `Usage:`; ranks are unique, in steps of 100 so a new command never renumbers another. */
  usageRank: number;
  /** Its line under `Usage:`, with the two leading spaces. */
  usage: string;
  /** Where its paragraph sits under `Commands:`; unique, in steps of 100. */
  helpRank: number;
  /** Its paragraph under `Commands:`, with the leading spaces of every line. */
  help: string;
  /** Checks the arguments, runs the command and returns the exit code. `rest` are the positionals after the command name. */
  run: (rest: readonly string[], values: CliValues, io: CliIo) => Promise<number>;
}
