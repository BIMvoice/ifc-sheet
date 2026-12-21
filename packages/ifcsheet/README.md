# @bimvoice/ifcsheet

The IfcSheet drawing-set engine: the project document, the starting set of views and sheets a model opens with, and PDF and DXF export, without a browser. The IfcSheet web app (`apps/viewer`) is a client of it.

Not on npm yet: the package is ready to install (one tarball, with the geometry engine inside) and waits for the `@bimvoice` npm scope; see `docs/architecture/npm-publishing.md`. The design is in [`docs/architecture/ifcsheet-engine.md`](../../docs/architecture/ifcsheet-engine.md).

## Install

Once published (not yet):

```sh
npx @bimvoice/ifcsheet build model.ifc --out set.pdf
npm install @bimvoice/ifcsheet
```

Today, from a clone, as one file you can install anywhere:

```sh
pnpm install && pnpm build:wasm && pnpm turbo run build --filter="@bimvoice/ifcsheet..."
node scripts/pack-ifcsheet.mjs --out /tmp/ifcsheet        # writes bimvoice-ifcsheet-<version>.tgz
cd /your/project && npm install /tmp/ifcsheet/bimvoice-ifcsheet-*.tgz
npx ifcsheet build model.ifc --out set.pdf
```

Node 22.13 or newer. The geometry engine (WebAssembly) is inside the package; nothing is downloaded at run time.

A smaller install: about 114 MB on disk by default, about 89 MB with `--omit=optional` (measured with npm 11 in an empty folder). The difference is the optional dependencies of `jspdf`, the PDF writer (`html2canvas`, `canvg`, `dompurify`, `core-js` and what they bring), which `jspdf` uses only to render HTML and SVG. IfcSheet never asks it to, so the drawing set and its PDF come out the same without them:

```sh
npm install --omit=optional @bimvoice/ifcsheet
```

`--omit=optional` applies to the whole install, so leave it off if something else in your project needs its optional dependencies.

## Use from an AI assistant (MCP)

The Model Context Protocol server with the IfcSheet tools (open a model, build a set, place views, issue) is `packages/mcp`. It is not published under an IfcSheet name yet (the package name is undecided, see `docs/architecture/npm-publishing.md`). From a clone, after `pnpm turbo run build --filter=@ifc-lite/mcp...`, Claude Desktop (`claude_desktop_config.json`) and Cursor (`.cursor/mcp.json`) take the same entry:

```json
{
  "mcpServers": {
    "ifcsheet": {
      "command": "node",
      "args": ["/path/to/ifcsheet/packages/mcp/dist/cli.js"]
    }
  }
}
```

When a package is published the entry becomes `"command": "npx", "args": ["-y", "<package name>"]`.

## Licence

MPL-2.0. IfcSheet derives from [ifc-lite](https://github.com/LTplus-AG/ifc-lite), also MPL-2.0; source files keep their headers, and the tarball carries `LICENSE` and `NOTICE`. The bundled font, Inter, is under the SIL Open Font License (`fonts/Inter-OFL.txt`).

## From an IFC to a drawing set, in your own program

One call takes the bytes of an IFC file and gives the drawing set back: the sheets, and the PDF, DXF and SVG files written from them.

```ts
import { readFileSync, writeFileSync } from 'node:fs';
import { drawingSetFromIfc } from '@bimvoice/ifcsheet/headless';

const set = await drawingSetFromIfc(readFileSync('house.ifc'), { annotate: true });

writeFileSync('house.pdf', await set.pdf());
for (const file of set.dxf()) writeFileSync(file.fileName, file.data);   // A-101.dxf, A-201.dxf, ...
for (const file of set.svg()) writeFileSync(file.fileName, file.data);   // A-101.svg, ...
writeFileSync('house.drawing-set.json', JSON.stringify(set.document, null, 2));
```

The set is the one the app makes when the model opens: a plan per level, the four elevations and the two proposed sections, on sheets numbered A-101, A-201 and so on. It is what `ifcsheet build house.ifc` writes; a test builds AC20-FZK-Haus both ways and compares the DXFs.

| Option | What it does | Default |
|---|---|---|
| `annotate` | `true` drafts dimension strings and tags on the plans and level marks on the elevations and sections; or a list of `dimension`, `tag`, `level` | none |
| `name` | the project's name, on the set and in every title block | the name of the model's IfcProject |
| `language` | `en` or `ro`: sheet and view names, labels, figures | `en` |
| `standard` | `ro` or `de`: that drawing standard's pens, title block and sheet numbering | the engine's own |
| `dxf` | `{ layers: 'pen' \| 'element', units: 'paper' \| 'model' }` | by pen, paper millimetres |
| `includeFarElements` | frame the set on everything, far-away small elements included | left out |

What comes back: `name`, `document` (the views and sheets, plain data), `sheets` (the shapes in paper millimetres), `notes`, `emptyViews` (plans that hold nothing), `annotated` (what was drafted on each view) and the three writers `pdf()`, `dxf()`, `svg()`. An unknown standard or language, a bad `annotate` and a model with no geometry throw a `DrawingSetRefusal` whose message says which.

It reads IFC2X3, IFC4 and IFC4X3 (STEP) and IFC5 (IFCX JSON). It needs the wasm geometry engine (`@ifc-lite/wasm`, built with `pnpm build:wasm` or fetched with `pnpm build:wasm:fetch`). In a browser, pass the font bytes to `set.pdf({ font })`.

### The steps one by one

For a saved project's own sheets, a set template or a different layout, call the steps yourself:

```ts
import { readFileSync, writeFileSync } from 'node:fs';
import { generateDefaultSet } from '@bimvoice/ifcsheet';
import { sheetGraphicToDxf, exportPdf, openModel, sheetGraphics } from '@bimvoice/ifcsheet/headless';

const model = await openModel(new Uint8Array(readFileSync('house.ifc')));
const set = generateDefaultSet(model);
if (!set) throw new Error('The model has no geometry to lay a set out on.');

const sheets = await sheetGraphics(set, model);
writeFileSync('house.pdf', await exportPdf(sheets));
for (const sheet of sheets) writeFileSync(`${sheet.number}.dxf`, sheetGraphicToDxf(sheet));
```

`openModel` parses the file and meshes it. `generateDefaultSet` lays out the views and sheets; `set.notes` says what the person should know (no storeys, drawings larger than their paper). `cli-commands/build.ts` is the full chain, with a project file, a template and the permit set.

## The `ifcsheet` command

```sh
ifcsheet build house.ifc --out set.pdf                       # one PDF, a page per sheet
ifcsheet build house.ifc --out out/set.pdf --dxf out/dxf     # plus A-101.dxf, A-201.dxf, ...
ifcsheet build house.ifc --out set.pdf --name "House Alpha"  # project name in the title blocks
ifcsheet build house.ifc --out set.pdf --template office.bvset # the sheets made by an office's set template (#21)
ifcsheet build house.ifc --out set.pdf --standard ro            # the Romanian pack's pens and title block (#365), or --standard de for the German pack; --project uses the project's own
ifcsheet build house.ifc --out set.pdf --project house.ifclite-project.json # the project's own sheets, as saved in the app (#479)
ifcsheet check house.ifc                                     # what the model lacks, in plain English
ifcsheet check house.ifc --json                              # the same as JSON
ifcsheet check house.ifc --project house.ifclite-project.json  # also the project's split schedules: an element in two parts, or in none
ifcsheet check house.ifc --ids byggesaksbim                    # also the Norwegian ByggesaksBIM requirements the model fails (a project that opted in has it run without the flag)
ifcsheet materials house.ifc --project house.ifclite-project.json  # how each material draws where a view cuts it, the project's table applied (--json for JSON)
ifcsheet boq house.ifc --project house.ifclite-project.json    # the bill of quantities (antemasuratoare): each article's total in its unit; --csv, --json, --detail, --locale ro
ifcsheet list house.ifc --project house.ifclite-project.json --schedule walls    # a schedule built from the Lists engine: the app's rows and totals; --csv, --json, --locale ro
ifcsheet --help
```

Exit code 0 on success, 1 when the work failed (unreadable file, a model with no geometry), 2 for a wrong command line. `build` needs the wasm bundle, as `openModel` does; `check` does not. `check` exits 0 when nothing would weaken the drawings and 1 when something would (or the file cannot be read): the findings are the model-readiness report of the app, one implementation (`readiness.ts`). `--project` (#260) reads a saved `.ifclite-project.json`: its schedules and sub-reports, and the joinery catalogue and symbol mapping the schedule rows depend on; the rows are built by `joineryScheduleData`, the one function the app also calls to list a model's doors and windows, and the findings carry the app's sentences. What it cannot see: edits made in the app and not yet exported to the IFC (the CLI reads the file as saved), and the project's views and sheets (no finding reads them yet; `build --project` prints them, below). `--template` (#21) makes the sheets by the rules of a `.bvset` file saved from a project in the app (`set-template.ts`, `set-template-apply.ts`, `set-template-file.ts`): a plan per storey counted from the ground storey, the elevations by direction, the sections by place, each sheet's paper and scale. A rule the model cannot meet is skipped and printed, a storey the template did not foresee is laid out as the automatic set lays it out, and the app and the command line run the same `applySetTemplate`. The schedules, title block layout and tag fields a template carries are added by the app, not by the command line. `build --project` (#479) prints the project's own set when it holds a sheet: its views (cut from the model here), its sheets with the viewports where they were put, the dimensions, texts and drafted lines on the views, and the schedules placed on sheets (lists, the room and area schedule, the bill of quantities, the drawing register), read and laid out by the app's own code (`project-set.ts`, `sheet-annotations.ts`, `sheet-schedules.ts`, `project-sheets.ts`); the symbols (the built-in library, the project's own, the north arrow turned to the model's north, the scale bar for the viewport's scale, the coordinate point; `symbols.ts`, `live-symbols.ts`, `site-frame.ts`) are printed, but a coordinate point on a model with a usable map conversion is not; the drafts and schedules a sheet holds that are not printed yet (that coordinate point, a text's frame or leader, and a dimension figure moved off its line) are named on stderr per sheet; the cross-reference marks (a section's "1 / A-301" under its letter, the elevation marks round the ground plan) are made from the sheets as they are, by the code the app draws them with (`cross-ref/`, #619), and printed; 3D views printed as raster captures are not printed and not named; and a project with no sheet gets the starting set, said on stderr too. It draws with the project's graphic standard (its pens) and title block layout, and `build --standard ro` or `--standard de` (#365) applies the Romanian or the German pack, the definition the app's "Install standard" applies (`standard-pack.ts`, `graphic-standard.ts`, `title-block-ro.ts`): the pens and the cartuș with Romanian captions (German: the pens and the standard layout with German captions); `--standard` wins over the project's own, an unknown id fails with the known ids, and without either the output is byte for byte what it was. The pack's number format and sheet numbering are not applied by the command line. The PDF's frame pen is the engine's own (0.5) whatever the standard. `boq` (#75) adds up the project's bill-of-quantities articles (`boqArticles`, entered in the app: IfcSheet ships no norm or article code) over the quantities the model declares, with `computeBoq`, the one function the app calls too. A unit that is not the quantity's is refused (exit 1) in words; an element that does not declare the quantity is named and left out of the sum, never counted as zero. The XLSX is the app's (its one writer); the command line prints text, `--csv` or `--json`, and reads the `.ifclite-project.json` sidecar, not a `.bvproj` package. The package is private, so run the built bin: `pnpm --filter @bimvoice/ifcsheet build`, then `node packages/ifcsheet/dist/bin.js build ...`.

## What the output is today

- **PDF**: one page per sheet at its paper size, vector lines and text in Inter (shipped in `fonts/`, SIL Open Font License; ș and ț print), true to scale. Each drawing is clipped to its viewport. A standard's pens and the drafted annotation are printed.
- **DXF**: one R2000 file per sheet in paper millimetres, written by the same code and the same layer names as the app's DXF button: `FRAME`, `TITLEBLOCK`, `CUT`, `SEEN`, `HIDDEN`, `SYMBOLS`, `VIEWPORT-LABELS` and the rest. With `--project`, the project's CAD layer standard (`cadLayers`) and line types apply. The sheet's text is TEXT, with ă, ș, ț as `\U+XXXX` escapes. A drafted line or text goes on `SHEET` (the app puts it on its drafting layer's name; a sheet layout does not carry that yet).

## Names

Names the engine gives (sheet names, view names) are English. Install another language with `setNameResolver`.

## Tests

`pnpm --filter @bimvoice/ifcsheet test`. The FZK-Haus tests (headless chain and `ifcsheet build`) need `pnpm fixtures` and the wasm build, and skips with a message without them.

### Golden sheets

`src/golden-sheets.models.test.ts` regenerates the starting drawing set of AC20-FZK-Haus and bloc-p4 and compares a digest of it with `benchmark/accepted/<model>.json`: per sheet the number, name, paper, scales, the count, point count and a hash of the path data (rounded to 0.01 mm) of the frame, the cut, the lines and each pen, a rounded bounding box and the text; per model the storeys, the room count, Au and its per-level totals. A change fails the test with one line per field, `sheet A-201: pens.SEEN stroke=#000000 fill=- #1.width: 0.25 -> 0.3`. When the change is intended, run `pnpm --filter @bimvoice/ifcsheet benchmark:update` and commit the JSON diff. More models (Skolebygg, Duplex, Schependomlaan) can be added locally with `IFCSHEET_BENCHMARK_MODELS=name=/path/model.ifc,...`; CI does not set it.

### Drawing quality

`src/drawing-quality.models.test.ts` draws and annotates the starting set of each committed model (AC20-FZK-Haus, bloc-p4, IfcOpenHouse) as `ifcsheet check-drawings --annotate` does, runs the drawing check, and compares the fault counts per sheet and kind with `benchmark/quality/<model>.json`. A count may only fall. A rise fails the test naming the sheet, the kind and the place of each such fault on the paper, `ac20-fzk-haus: sheet A-101: text-over-cut rose from 1 to 2`. A fall, or a changed list of sheets, fails asking for `pnpm --filter @bimvoice/ifcsheet quality:update`; commit the JSON diff. The update refuses a rise unless `IFCSHEET_QUALITY_ALLOW_RISE=1` is set too, and the pull request then says why. `pnpm --filter @bimvoice/ifcsheet quality` runs the gate alone. It needs the wasm build: without it the test skips locally and fails in CI.
