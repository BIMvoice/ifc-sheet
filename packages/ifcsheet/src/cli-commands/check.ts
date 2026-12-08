/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/** `ifcsheet check`: the model-readiness report. The argument checks and the call, as `run` in `cli.ts` had them before the commands became a registry. */

import { readFile } from 'node:fs/promises';
import { basename } from 'node:path';
import { byggesaksbimReadiness, ModelRefusal, openModel, readProjectFile, readinessWithProject, type ProjectFacts } from '../headless.js';
import { describeReadiness, WARNING_KINDS } from '../readiness.js';
import { type CliIo } from '../cli-command.js';
import { EXIT, type CliCommand } from '../cli-command.js';
import { commandLanguage, localeProblem } from '../cli-language.js';
import { cliSayFor } from '../cli-words.js';

/** `ifcsheet check`: exit 0 when the model lacks nothing the drawings read, 1 when something would weaken them. */
async function check(file: string, json: boolean, projectFile: string | undefined, includeFarElements: boolean, ids: string | undefined, locale: string | undefined, io: CliIo): Promise<number> {
  let bytes: Uint8Array;
  try {
    bytes = new Uint8Array(await readFile(file));
  } catch (error) {
    io.stderr(`ifcsheet: cannot read ${file}: ${(error as NodeJS.ErrnoException).code === 'ENOENT' ? 'no such file' : (error as Error).message}\n`);
    return EXIT.failed;
  }
  let project: ProjectFacts | undefined;
  if (projectFile !== undefined) {
    let projectText: string;
    try {
      projectText = await readFile(projectFile, 'utf8');
    } catch (error) {
      io.stderr(`ifcsheet: cannot read ${projectFile}: ${(error as NodeJS.ErrnoException).code === 'ENOENT' ? 'no such file' : (error as Error).message}\n`);
      return EXIT.failed;
    }
    try {
      project = readProjectFile(projectText);
    } catch (error) {
      io.stderr(`ifcsheet: ${projectFile} cannot be used as a project: ${(error as Error).message}\n`);
      return EXIT.failed;
    }
  }
  const language = commandLanguage({ ...(project ? { project } : {}), ...(locale !== undefined ? { locale } : {}) }, io);
  const say = cliSayFor(language);
  // The counts read the entity tables; the elements the views are framed without are measured on the meshes, so the geometry is read too (a model with none is still reported on). The project's own setting counts as the flag.
  const include = includeFarElements || project?.includeFarElements === true;
  let opened;
  try {
    opened = await openModel(bytes, { includeFarElements: include });
  } catch (error) {
    if (error instanceof ModelRefusal) throw error;
    io.stderr(`ifcsheet: the geometry could not be read (${(error as Error).message}); the far-away elements are not checked\n`);
    opened = await openModel(bytes, { geometry: false });
  }
  // The requirement set, when the flag asks for it or the project opted in: run over the model, its failures said after the model's own.
  let norway: Awaited<ReturnType<typeof byggesaksbimReadiness>> = [];
  if (ids === 'byggesaksbim' || project?.byggesaksbim === true) {
    try {
      norway = await byggesaksbimReadiness([{ dataStore: opened.dataStore }]);
    } catch (error) {
      // Not an empty list: that reads as "all good". The check did not run, so the command fails and says why.
      io.stderr(`ifcsheet: The ByggesaksBIM check could not run: ${(error as Error).message}\n`);
      return EXIT.failed;
    }
  }
  // A warning (a title block value longer than ISO 7200 recommends) is listed and marked, and does not make the project not ready.
  const findings = [...readinessWithProject(opened, project), ...norway].map((f) => ({ kind: f.kind, ...describeReadiness(f, language), params: f.params, ...(WARNING_KINDS.has(f.kind) ? { severity: 'warning' as const } : {}) }));
  const blocking = findings.filter((f) => f.severity !== 'warning').length;
  if (json) {
    io.stdout(`${JSON.stringify({ file, ...(projectFile !== undefined ? { project: projectFile } : {}), ready: blocking === 0, findings }, null, 2)}\n`);
  } else if (findings.length === 0) {
    io.stdout(`${file}: ${say('check.ready')}\n`);
  } else {
    io.stdout(`${file}: ${blocking === 0 ? say('check.ready') : blocking === 1 ? say('check.lacksOne') : say('check.lacksMany', { count: blocking })}\n`);
    for (const f of findings) io.stdout(`\n- ${f.missing}\n  ${f.effect}\n`);
  }
  return blocking === 0 ? EXIT.ok : EXIT.failed;
}

export const checkCommand: CliCommand = {
  name: 'check',
  usageRank: 200,
  usage: `  ifcsheet check <model.ifc> [--project <file>] [--ids byggesaksbim] [--json] [--include-far-elements] [--locale <ro|en>]`,
  helpRank: 200,
  help: `  check   The model-readiness report: what the IFC lacks (storeys, rooms, materials,
          quantity sets, unique GlobalIds) and which drawings and schedules are
          weaker for it. Plain text in the language the project records, else --locale (ro or en), else English; or JSON with --json. With --project, also what the
          saved project's split schedules get wrong (an element listed in more than one
          part, or in no part) and the title block values its layout cuts short on a sheet.
          With --ids byggesaksbim (or a project that opted in), also the requirements of Norway's
          ByggesaksBIM (DiBK) that the model fails.`,
  async run(rest, values, io) {
    const badLocale = localeProblem(values.locale);
    if (badLocale) {
      io.stderr(badLocale);
      return EXIT.usage;
    }
    if (rest.length !== 1 || values.out || values.dxf || values.name || values.csv || values.detail || values.handover || values.pattern || values.template !== undefined || values.schedule !== undefined) {
      io.stderr('ifcsheet check takes one model, --project, --ids, --json, --include-far-elements and --locale only: ifcsheet check <model.ifc> [--project <file>] [--ids byggesaksbim] [--json] [--include-far-elements] [--locale <ro|en>]\n');
      return EXIT.usage;
    }
    if (values.ids !== undefined && values.ids !== 'byggesaksbim') {
      io.stderr(`ifcsheet check: unknown --ids "${values.ids}" (known: byggesaksbim)\n`);
      return EXIT.usage;
    }
    try {
      return await check(rest[0], values.json === true, values.project, values['include-far-elements'] === true, values.ids, values.locale, io);
    } catch (error) {
      io.stderr(`ifcsheet: check of ${basename(rest[0])} failed: ${(error as Error).message}\n`);
      return EXIT.failed;
    }
  },
};
