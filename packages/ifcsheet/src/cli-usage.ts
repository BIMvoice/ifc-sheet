/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/** The help text of `ifcsheet`, assembled from the registered commands (`cli-commands/index.ts`). */

import type { CliCommand } from './cli-command.js';

const HEAD = `ifcsheet: drawing sets from IFC models`;

const OPTIONS = `Options:
  --out <file>     The PDF to write (required for build unless --handover is given).
  --dxf <dir>      Also write a DXF per sheet into this directory (created if absent).
  --handover <zip> Also write the handover package: the PDF, a DXF per sheet and the IFC as given, in one ZIP. The app's
                   package adds the schedules and the drawing list as XLSX; DWG export is not available yet.
  --pattern <p>    How --handover names its files, with {project} {number} {sheet} {revision} {date} {issue}
                   (default "{number} {sheet}": A-101 Ground floor.dxf). Plain ASCII, no path separators.
  --template <file> A set template (.bvset) for build: which sheets, which views on them, at which scale.
  --pac            Build the submission PDF of the permit project (PAC): the opis page, then the PAC sheets. Not with --template.
  --intervention <w> With --pac: the works, new (default), existing (an intervention on an existing building: Anexa 2 point 1.4.4 applies) or
                   interior (interior only: the items 1.4.4 lifts show "Nu este cazul").
  --pac-mode <m>   With --pac: the permit project, full (Anexa 2, default) or rural (Anexa 3, the simplified one for a rural house). Wins over the --project's.
  --standard <id>  A drawing standard for build: its pens and title block (known: ro, the Romanian pack of the app's "Install standard"; iso7200 and iso7200-de, the ISO 7200 title block alone, in the
                   --locale's words or in German).
                   Wins over the project's own graphic standard and title block layout; without it a --project's are used.
  --annotate[=<what>] For build (and check-drawings), annotate the views before writing: dimension strings and tags on the plans; the heights beside the sections; level marks,
                   door and window tags and the tags of the rooms cut on the elevations and sections, as "Annotate the set" does in the app. <what> is all (default), a list of dimension, tag and level
                   (dimension,tag), or the name of an annotation preset of the --project. What the project already drew is kept; a second
                   run adds only what is missing.
  --register       For build: add the drawing register, a row for every sheet of the set, on a sheet of its own ahead of the drawings (A-000).
                   A --project that has one on a sheet keeps that one. Not with --pac or --book.
  --per-sheet <n>  For build and check-drawings, how many drawings a sheet of a new set holds: two (default), or fit, as many plans, elevations or
                   sections as stand clear of each other at the same scale with room for their annotation, on paper up to A1. A --project's
                   own sheets stay as they are. Not with --pac, --template or --book.
  --fail-on <s>    For check-drawings: exit 1 when a fault of that severity (error or warning) is found; without it the exit code is 0 whatever is found.
  --fix            For check-drawings with a --project: apply the safe fixes (a dimension figure far from its line goes back to its place; a text
                   over another text moves to the nearest free place), prove on the redrawn sheets that none leaves a new fault, and write the project file.
  --book <name>    For build with a --project: print only that book of the project (a named selection of sheets, in its order; the id works too) as one PDF,
                   the project's drawing register first when it has one, listing only the book's sheets; page numbers follow the book, sheet numbers stay.
  --status <text>  For build, print this status ("For tender", at most 40 characters) in a box beside the title block of every sheet. Wins over the
                   --project's; --status "" prints none.
  --name <name>    The project name for the title blocks (default: the model's).
  --project <file> A saved project (.ifclite-project.json): for check, its schedules, joinery catalogue and symbol mapping; for build, its list
                   schedules are printed as text after the build too; for rooms, its number format.
  --schedule <id>  The list schedule that list runs: its id or name.
  --ids <name>     For check, also run a requirement set over the model and report what fails (known: byggesaksbim, the Norwegian
                   ByggesaksBIM requirements; a project that opts in has it run without the flag).
  --include-far-elements  Frame the views on everything the storeys contain, small elements far from the building too
                   (a survey point, an origin cube). By default they are left out of the framing only and named by check.
  --json           Print the check as JSON: { file, ready, findings: [{ kind, missing, effect, params }] } (with --project, also project).
  --csv            Print the rooms schedule or the list as CSV (plain numbers).
  --locale <l>     The language of the rooms schedule: ro writes "12,50" and the Romanian headings (default en). On build, the language the sheets and views are named in when the project records none.
  -h, --help       Show this help.
  -v, --version    Show the version.

Exit code 0 on success (for check: nothing would weaken the drawings), 1 when the work
failed (for check: something would weaken them, or the file cannot be read), 2 for a
wrong command line.
`;

/** The help text for `commands`: their usage lines by `usageRank`, their paragraphs by `helpRank`, then the shared options. */
export function composeUsage(commands: readonly CliCommand[]): string {
  const byUsage = [...commands].sort((a, b) => a.usageRank - b.usageRank);
  const byHelp = [...commands].sort((a, b) => a.helpRank - b.helpRank);
  return `${HEAD}\n\nUsage:\n${byUsage.map((c) => c.usage).join('\n')}\n\nCommands:\n${byHelp.map((c) => c.help).join('\n')}\n\n${OPTIONS}`;
}
