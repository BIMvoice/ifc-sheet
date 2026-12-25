/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * `ifcsheet check-drawings` (#994): the sheets of a model, or of its project, drawn as `ifcsheet build` draws them (with `--annotate`
 * annotated first), and the drafting faults the drawing check finds on them. The drawing is the one `build` writes; nothing is written.
 */

import { readFile } from 'node:fs/promises';
import { basename } from 'node:path';
import { commandLanguage } from './cli-language.js';
import { EXIT, sayDamage, type CliIo } from './cli-command.js';
import { buildStandard, unknownStandardMessage } from './cli-standard.js';
import { drawForCheck, readCheckProject, type CheckProject, type DrawnForCheck } from './drawing-check-run.js';
import { readAnnotateSpec, type AnnotateSpec } from './annotate/spec.js';
import { openModel } from './model.js';
import { nothingToDraw } from './set-start-notes.js';

export type { DrawnForCheck };

const unreadable = (file: string, error: unknown): string => `ifcsheet: cannot read ${file}: ${(error as NodeJS.ErrnoException).code === 'ENOENT' ? 'no such file' : (error as Error).message}\n`;

/** The sheets as `build` draws them, or the exit code to leave with (its message already said). The drawing itself is `drawForCheck`, which the app's check calls too. */
export async function drawnForCheck(args: { model: string; project?: string; annotate?: string; locale?: string; fit?: boolean; includeFarElements: boolean }, io: CliIo): Promise<DrawnForCheck | number> {
  let bytes: Uint8Array;
  try {
    bytes = new Uint8Array(await readFile(args.model));
  } catch (error) {
    io.stderr(unreadable(args.model, error));
    return EXIT.failed;
  }
  let read: CheckProject | undefined;
  if (args.project !== undefined) {
    let text: string;
    try { text = await readFile(args.project, 'utf8'); } catch (error) {
      io.stderr(unreadable(args.project, error));
      return EXIT.failed;
    }
    try {
      read = readCheckProject(text);
    } catch (error) {
      io.stderr(`ifcsheet: ${args.project} cannot be used as a project: ${(error as Error).message}\n`);
      return EXIT.failed;
    }
  }
  const project = read?.project;
  let annotate: AnnotateSpec | undefined;
  if (args.annotate !== undefined) {
    const spec = readAnnotateSpec(args.annotate, read?.presets ?? []);
    if ('error' in spec) {
      io.stderr(`ifcsheet check-drawings --annotate: ${spec.error}\n`);
      return EXIT.usage;
    }
    annotate = spec;
  }
  const language = commandLanguage({ ...(project ? { project } : {}), ...(args.locale !== undefined ? { locale: args.locale } : {}) }, io);
  const standard = buildStandard(undefined, project);
  if (!standard) {
    io.stderr(unknownStandardMessage(''));
    return EXIT.usage;
  }
  const model = await openModel(bytes, { includeFarElements: args.includeFarElements, fileName: basename(args.model) });
  sayDamage(args.model, model, io);
  const drawn = await drawForCheck({
    model, modelName: basename(args.model), ...(project ? { project } : {}), ...(read ? { tagAllTypes: read.tagAllTypes } : {}), ...(annotate ? { annotate } : {}), ...(args.fit ? { perSheet: 'fit' } : {}), language, standard,
    onLeftOut: (left) => io.stderr(`ifcsheet: ${left.sheet}: ${left.what} not printed yet.\n`),
  });
  if (!drawn) {
    io.stderr(`ifcsheet: ${args.model} ${nothingToDraw(model)}.\n`);
    return EXIT.failed;
  }
  return drawn;
}
