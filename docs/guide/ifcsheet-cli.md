# Drawing sets from the command line

The `ifcsheet` command makes a drawing set from an IFC file without opening the app. It writes a PDF, a DXF per sheet and a handover ZIP. It also prints the checks and schedules you would read in the app: readiness, rooms, materials, bill of quantities, lists and classification.

Use it when you want the same set every time, on a server, or for many models in a row. The model is never changed. The command reads it and writes new files.

## Install and run

The package is not on npm yet. For now you run it from a copy of the repository. You need Node.js 22.13 or newer (or 24).

```bash
git clone https://github.com/BIMvoice/ifcsheet.git
cd ifcsheet
corepack enable && pnpm install
pnpm build:wasm:fetch
pnpm exec turbo run build --filter=@bimvoice/ifcsheet
```

After the build, the command is a Node script:

```bash
node packages/ifcsheet/dist/bin.js --version
```

```text
0.1.0
```

The examples below say `ifcsheet`. Make that a shortcut, run from the repository folder:

```bash
alias ifcsheet="node $PWD/packages/ifcsheet/dist/bin.js"
```

The examples use `AC20-FZK-Haus.ifc`, the small house in the repository (`apps/viewer/src/test/__fixtures__/`). Use your own file instead.

!!! note "Progress lines"
    When the engine opens a model it may print lines that start with `[IFC-LITE]`. They are progress notes, not results. The output shown on this page leaves them out.

## Build a drawing set

```bash
ifcsheet build AC20-FZK-Haus.ifc --out set.pdf --dxf dxf --handover pack.zip
```

```text
set.pdf: 4 sheets (Projekt-FZK-Haus)
pack.zip: 6 files
  Projekt-FZK-Haus.pdf
  A-101 Floor plans.dxf
  A-201 Elevations south and north.dxf
  A-202 Elevations east and west.dxf
  A-301 Sections.dxf
  AC20-FZK-Haus.ifc
```

The set has a plan per level, the four elevations and two sections, on numbered sheets. `set.pdf` has one page per sheet, true to scale. `dxf/` holds `A-101.dxf`, `A-201.dxf` and so on. `pack.zip` holds the PDF, the DXFs and your IFC as given.

You need `--out`, `--handover`, or both. The options:

| Option | What it does |
| --- | --- |
| `--out set.pdf` | Where to write the PDF. |
| `--dxf dir` | Also write one DXF per sheet into `dir`. The folder is created. |
| `--dxf-layers element` | Put each element class on its own layer (A-WALL-EXTR, A-DOOR, A-GLAZ...) instead of a layer per pen. A proxy, or another class that does not say what the thing is, goes on `X-ELEM-<NAME>`: the name of its type, else its ObjectType, else its own Name. Nothing stays on a pen layer: the frame, title block, view titles, legend and the rest each have a named layer (A-ANNO-TTLB, A-ANNO-TITL, A-ANNO-LEGN...), and a line that names no element is on `X-LINE`. A cut face's material hatch is on its element's layer. |
| `--dxf-units model` | Write each view at its true size in metres, a CAD working file, instead of paper millimetres. `model-mm`: in millimetres. |
| `--dxf-hatches strokes` | Write a cut face's material pattern as the lines the sheet draws it with, instead of one HATCH of the pattern. See below. |
| `--handover pack.zip` | Also write the handover ZIP. The app's package adds the schedules as XLSX. |
| `--pattern "{number} {sheet}"` | How the files in the ZIP are named. Fields: `{project}` `{number}` `{sheet}` `{revision}` `{date}` `{issue}`. |
| `--register` | Add the drawing register, a row for every sheet of the set (number, title, scale, revision and date), on a sheet of its own ahead of the drawings (`A-000`). A `--project` that has one on a sheet keeps that one. Not with `--pac` or `--book`. |
| `--per-sheet <two\|fit>` | How many drawings a sheet of a new set holds: `two` (default), or `fit`, as many plans, elevations or sections as stand clear of each other at the same scale with room for their annotation, on paper up to A1. The project's own sheets stay as they are. Also on `check-drawings`. Not with `--pac`, `--template` or `--book`. |
| `--status "For tender"` | Print this status, at most 40 characters, in a box beside the title block of every sheet. Without it, the status saved in the `--project` is printed, if there is one. `--status ""` prints none. |
| `--name "Casa FZK"` | The project name in the title blocks. Default: the name in the model. |
| `--project file` | A saved project, `.ifclite-project.json`. Uses its pens and title block layout. |
| `--standard ro` | The Romanian pack: its pens and its title block with Romanian captions. |
| `--standard iso7200` | The ISO 7200:2004 title block alone (180 mm wide; the pens stay the project's): captions in Romanian under `--locale ro`, else English. `--standard iso7200-de` has German captions. |
| `--template office.bvset` | Make the sheets by the rules of your office's set template. |
| `--annotate` | Draft the dimensions, tags and level marks of "Annotate the set" before writing: dimension strings and door, window and room tags on the plans; on the elevations and sections, level marks, a tag for each door and window the view shows and the tags of the rooms a section cuts. A set that marks its doors and windows and has no schedule of them also gets one, on a sheet of its own (A-601); not with `--pac`, `--template` or `--book`. `--annotate=dimension,tag` picks commands (`dimension`, `tag`, `level`); `--annotate="Name"` runs an annotation preset of the `--project`. What the project already drew is kept, and a second run adds only what is missing. |
| `--include-far-elements` | Frame the views on everything, including small objects far from the building. |

A cut face hatched with its material's pattern (brick, concrete, insulation) is one HATCH of that pattern in the DXF, its lines defined in the file as the DXF format describes it, so it can be edited as a hatch. FreeCAD 1.1.3 imports the file but shows no pattern, because its DXF importer skips HATCH entities. For FreeCAD, add `--dxf-hatches strokes`: the pattern is then written as lines, as the sheet draws it. In the app, the same choice is "DXF hatches: Strokes (for FreeCAD)" in the DXF options. The file was opened in FreeCAD only; other CAD programs were not tried.

Two runs on the same model draw the same sheets. The PDF files still differ in two places: the creation date and the file identifier, which every PDF carries. To get the same file byte for byte, set `SOURCE_DATE_EPOCH` (seconds since 1970) for both runs:

```bash
SOURCE_DATE_EPOCH=1792454400 ifcsheet build AC20-FZK-Haus.ifc --out set.pdf
```

The PDF then states that time as its creation date, written in UTC, and its identifier is made from that time and the set's name. The date in the title blocks of the starting set, and `{date}` in the names of a `--handover` ZIP, are that day too (in UTC), so the file is the same on any day and on a machine in any time zone. Without the variable, the title blocks carry today's date.

The value is a whole number of seconds, digits only, up to 2145916799 (the end of 2037). Anything else (a negative or fractional number, milliseconds, a word) is ignored: `ifcsheet` prints one warning and the PDF states the time it was made.

### The office template

In the app, the project drawer's **My template** saves the open project as one office template: how the set is made (sheets, scales, numbering, schedules, title block), the library it is drawn with (layers, text and dimension styles, hatch patterns, materials, annotation types, symbols, view templates), the units, pens and hatch defaults, and the pattern, scale, text height, styles and layer you draw with at that moment. The model, the drawn sheets and the annotations are never in it. Turn on **Use for new projects** and a model with no project of its own starts from it; the switch is also on the start page, and the page the set arrives on lists what came from the template. **Update my template** shows what the open project would change in it before anything is written. The template is one `.bvset` file you can send to a colleague. Templates saved before this read as they did, and an older version of the app applies the sheet rules of a new one and ignores the rest. The command line applies the sheet rules and the numbering, not the library and the drafting settings.

### With a project and the Romanian standard

```bash
ifcsheet build AC20-FZK-Haus.ifc --out ro.pdf --project fzk.ifclite-project.json --standard ro --name "Casa FZK"
```

```text
ro.pdf: 4 sheets (Casa FZK)

Pereti pe tip
Type                       Count  NetSideArea (m²)
Leichtbeton 102890359 300      8            136,28
Leichtbeton 102890359 240      5             54,19
Total                         13            190,47
```

`--standard` wins over the project's own pens and title block. An unknown id stops with the list of known ones (`ro`, `de`, `iso7200`, `iso7200-de`). When you give `--project`, the schedules saved in it are printed after the build. If the project holds sheets, the PDF is the project's own set: its sheets with the views where you put them, the dimensions (linear, aligned, radial and angular), texts, leaders, level marks, grid axes, hatches, symbols (the north arrow turns to the model's north, the scale bar fits the viewport's scale), lines, circles and arcs you drew on the views, and the schedules you placed: lists, the room and area schedule, the room finishes schedule, the material takeoff, the quantities by type, the areas and urban indicators, the bill of quantities, the drawing register, and the door, window and combined schedules (each card with the views cut from the model's own geometry, the typed cells, the sub-reports and the text rows). A project without sheets gets the starting set. The build says on stderr which one it printed, and names per sheet what it does not print yet (a coordinate point on a georeferenced model, a text's frame or leader, and a dimension figure moved off its line). A door or window schedule of a model with no door or window is left out and said.

### Permit project (PAC)

```bash
ifcsheet build AC20-FZK-Haus.ifc --out pac.pdf --pac --locale ro
```

```text
pac.pdf: 3 sheets (Projekt-FZK-Haus)
```

`--pac` builds the sheets of the permit project under Legea 169/2026, Anexa 2: plans, facades and sections. The PDF opens with the opis page. It lists each item Anexa 2 asks for and says whether your file holds it. Related options:

- `--locale ro` or `--locale en`: the language of the opis page and the sheets. The default is Romanian.
- `--intervention new|existing|interior`: the kind of works. The default is `new`.
- `--pac-mode full|rural`: `rural` builds the simplified Anexa 3 sheets for a rural house, without the opis.

`--pac` does not go with `--template`. A fix so that the Romanian title block, notice and dates are drawn on `--pac` sheets is in review and not part of the command yet.

## Check readiness

```bash
ifcsheet check AC20-FZK-Haus.ifc
```

```text
AC20-FZK-Haus.ifc: 1 thing the model lacks

- 4 of 82 elements have no material.
  The material takeoff leaves them out, and a label's Material field stays empty.
```

`check` says what the IFC lacks and which drawings get weaker for it: storeys, rooms, materials, quantities, unique GlobalIds. Run it before you build.

Every command also takes an `.ifczip`: it reads the one model inside. A zip with no model, with more than one, damaged, or unpacking to more than 4 GiB is refused with one sentence and exit code 1.

A model with no storeys still gets a set: one plan cut at mid-height, the elevations and the sections. `build` says so on stderr, names any element so far from the rest that it was left out of the frame (`--include-far-elements` frames it too), and exits 0. A model with nothing to draw is refused with exit code 1.

- `--json` prints the same as data: `{ file, ready, findings }`.
- `--project file` also checks the schedules saved in the project. It names an element listed in two parts, or in none.

## Rooms

```bash
ifcsheet rooms AC20-FZK-Haus.ifc
```

```text
No.  Room                 Level         Useful area m²  Perimeter m
1    Flur                 Erdgeschoss            11.19        17.70
2    Buero                Erdgeschoss            12.60        14.42
...
     Total Erdgeschoss                           98.83
7    Galerie              Dachgeschoss           74.51        41.60
     Total Dachgeschoss                          74.51
     Total building (Au)                        173.34

7 rooms; areas from 7 model quantity, 0 geometry. Left out: 0 external, 0 area-scheme (GFA), 0 split into rooms of their own.
```

One line per room, a total per level and the building total (Au). The last line says where the areas came from: the model's own area quantity first, else the footprint of the room's geometry. Add `--csv` or `--json` for a file you can open in a spreadsheet.

## Materials

```bash
ifcsheet materials AC20-FZK-Haus.ifc
```

```text
Holz                             hatch none; fill ifc; guessed from the name
Leichtbeton 102890359            hatch CONCRETE x1, hairline pen; fill ifc; guessed from the name
Stahlbeton 65690                 hatch CONCRETE x1, hairline pen; fill ifc; guessed from the name
...
```

For each material: how it draws where a view cuts it. "Guessed from the name" means your project has no row for it, so the hatch follows the material name. Add `--project file` to use the table from your project. `--json` is available.

## Bill of quantities

`boq` adds up the articles of your project (`antemasuratoare`). Articles are entered in the app. IfcSheet ships no norm and no article codes. A project is required.

```bash
ifcsheet boq AC20-FZK-Haus.ifc --project fzk.ifclite-project.json --locale ro --detail
```

```text
Antemăsurătoare: AC20-FZK-Haus.ifc

1. ZID-01  Pereti 24 cm  13,13 m³
     Leichtbeton 102890359 240: 13,13
2. ZID-02  Pereti 30 cm  43,42 m³
     Leichtbeton 102890359 300: 43,42
```

Each article gets its total in its own unit. Article 2 has 5 percent waste, so its total is 5 percent above the plain wall volume. `--detail` adds a line per type. `--csv` and `--json` are available.

An element that does not declare the quantity is named and left out of the sum. It is never counted as zero. A unit that does not fit the quantity (cubic metres for a length) stops the command with an explanation and exit code 1.

## Lists

`list` runs a schedule defined in the project's Lists, with the same rows and totals as the app.

```bash
ifcsheet list AC20-FZK-Haus.ifc --project fzk.ifclite-project.json
```

```text
Pereti pe tip
Type                       Count  NetSideArea (m²)
Leichtbeton 102890359 300      8            136,28
Leichtbeton 102890359 240      5             54,19
Total                         13            190,47
```

When the project has more than one schedule, name one with `--schedule <id or name>`. `--csv` gives the file the app exports.

## Classification

```bash
ifcsheet classify AC20-FZK-Haus.ifc --project fzk.ifclite-project.json
```

```text
AC20-FZK-Haus.ifc: Cod birou

-                  BeamType: Radial Gradient Fill 1515460218 200 x 240  x1
20.10              DoorType: Eingangstür  x1
10.20              WallType: Leichtbeton 102890359 240  x5
10.20              WallType: Leichtbeton 102890359 300  x8
...
64 elements have no code.
```

Every type in the model, with its code. The model's own classification reference comes first. If it has none, the project's table of your office codes is used. A dash means no code. The last line counts the elements with no code. With several systems in the project, pick one with `--system <name>`. `--csv` and `--json` are available.

## Numbers: decimal comma

Numbers follow the project's "Units and numbers" setting. A Romanian project writes `12,50`. Without a project, you get a point (`12.50`).

- `--project file` applies the project's setting to `rooms`, `boq` and `list`.
- `--locale ro` on `rooms`, `boq` and `list` writes the decimal comma and Romanian headings. `--locale en` is the default.
- `--csv` always writes plain numbers with a point, so a script can read them.

Here is the small project file used on this page. Save it as `fzk.ifclite-project.json`. It sets the decimal comma, two articles, one list and one code table.

```json
{
  "format": "ifclite-project",
  "version": 1,
  "name": "Casa FZK",
  "unitsAndNumbers": { "separator": "comma", "decimals": { "area": 2, "volume": 2 } },
  "boqArticles": [
    { "id": "a1", "code": "ZID-01", "description": "Pereti 24 cm", "unit": "m3", "typeName": "Leichtbeton 102890359 240", "quantity": "NetVolume", "factor": 1 },
    { "id": "a2", "code": "ZID-02", "description": "Pereti 30 cm", "unit": "m3", "typeName": "Leichtbeton 102890359 300", "quantity": "NetVolume", "factor": 1, "waste": 5 }
  ],
  "classificationMappings": [
    { "id": "c1", "system": { "name": "Cod birou" }, "rules": [
      { "by": "class", "match": "IfcWallStandardCase", "code": "10.20", "title": "Pereti" },
      { "by": "class", "match": "IfcDoor", "code": "20.10", "title": "Usi" }
    ] }
  ],
  "schedules": [
    { "id": "walls", "name": "Pereti pe tip", "kind": "list", "createdAt": 1,
      "list": { "filter": { "classes": ["IfcWallStandardCase"] },
        "columns": [ { "id": "type", "source": "attribute", "propertyName": "Type" },
                     { "id": "area", "source": "quantity", "psetName": "BaseQuantities", "propertyName": "NetSideArea" } ],
        "groupBy": ["type"], "sum": ["area"] } }
  ]
}
```

In daily work you save the project from the app instead of writing it by hand.

## Check the drawings

```bash
ifcsheet check-drawings AC20-FZK-Haus.ifc --annotate
```

`check-drawings` draws the sheets as `build` draws them and lists the drafting faults on the paper: a text over another text, over a line of another dimension or over the outline of a cut face; the annotation of one view over the drawing beside it; anything outside the frame or over the title block; the ticks of a dimension or a level triangle without their figure; a figure further than 15 mm from its line; a text under 1.8 mm. Each fault has its sheet, kind, severity (`error` or `warning`), place on the paper in millimetres and the texts involved. Nothing is written unless `--fix` is given. It is not `check`, which reports what the IFC lacks; the title block values a layout cuts short are reported by `check --project`.

- `--project file` draws the project's own sheets. `--annotate` annotates first, as `build --annotate` does.
- `--json` prints `{ file, sheets, counts, faults }`, every fault with `at`, `box`, `items`, `message` and `safe_fix` (`true` with the `fix` that `--fix` applies).
- `--fix` (with `--project`, not with `--annotate`) applies the safe fixes to the project's drafts and saves the project file: a dimension figure further than 15 mm from its line goes back to its place on the line, and a plain text printed over another text moves to the nearest free place on the paper. The sheets are drawn and checked again, a fix that leaves a fault the first check did not have is taken back, and the faults left are listed; with `--json` the result has `fix: { applied, reverted, before }`. Every other kind of fault needs a decision and is left alone.
- `--fail-on error` (or `warning`) exits 1 when a fault of that severity is found. Without it the exit code is 0 whatever is found.

The app runs the same check on the project it has open: under "What is missing", "Check the drawings" lists these faults by sheet, and "Fix the safe ones" applies the same safe fixes as one undo step. It lists what `check-drawings <model> --project <file>` lists for the saved project.

## Exit codes

| Code | Meaning |
| --- | --- |
| 0 | It worked. For `check`: nothing would weaken the drawings. |
| 1 | The work failed: the file cannot be read, the model has no geometry, a unit does not fit. For `check`: something would weaken the drawings. |
| 2 | The command line is wrong: an unknown command, an unknown standard, `build` without `--out`. |

Check the code in a script with `ifcsheet check model.ifc || echo "not ready"`.

## What the command does not do

- It reads the IFC as saved. Edits made in the app and not yet exported are not seen.
- The PDF has pens and the title block, but no dimensions, tags or annotations. Those are drawn in the app.
- The DXF holds lines and no text.
- The XLSX export is the app's. The command prints text, CSV or JSON.

For AI assistants that drive the same engine, see [IfcSheet for AI agents (MCP)](ifcsheet-mcp.md).
