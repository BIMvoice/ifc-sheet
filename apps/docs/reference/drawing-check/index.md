---
title: The drawing check
description: Find text over text, dimensions without figures and other faults on the paper, and fix the safe ones, with the command line or MCP.
keywords: drawing check, check drawings, faults, overlap, text over text, check-drawings, fix drawings, quality, errors, warnings, fail on error, verificare
---

# The drawing check

You find faults on the paper, such as text printed over other text. You can fix the safe ones in one step.

The drawing check is in the engine only. You run it with the [command line](/reference/command-line/) or with [MCP](/reference/mcp/). The app has no panel for it. In the app, use **What is missing**. See [Annotate the set](/guide/annotate-the-set/).

The drawing check is not the same as `ifcsheet check`. The command `check` says what the IFC lacks. The drawing check looks at the finished sheets.

## What it finds

The check draws the sheets the way the PDF is drawn. It lists these faults:

- A text over another text.
- A text over the line of another dimension.
- A text over the outline of a cut face.
- The annotation of one view over the drawing beside it.
- Anything outside the frame or over the title block.
- The ticks of a dimension, or a level triangle, without its figure.
- A figure further than 15 mm from its line.
- A text smaller than 1.8 mm.

Every fault has its sheet, its kind and its place on the paper in millimetres. It also has a severity: `error` or `warning`. It names the texts involved. The place is the same in every run, so you can compare two runs.

## Steps (command line)

1. Open a terminal.
2. Run the check on a model:

   ```bash
   ifcsheet check-drawings AC20-FZK-Haus.ifc --annotate
   ```

   `--annotate` annotates the set first, as `build --annotate` does. For a saved project, use `--project file` instead.
3. Read the list. Add `--json` if a program reads the result.
4. To fix the safe faults, run it again with `--project file` and `--fix`.

Nothing is written unless you give `--fix`.

## What a safe fix does

A fix is safe when it needs no decision. The check applies two:

- A dimension figure further than 15 mm from its line goes back to its place on the line.
- A plain text printed over another text moves to the nearest free place on the paper.

After the fixes, IfcSheet draws and checks the sheets again. If a fix leaves a fault that the first check did not have, it is taken back. Every other kind of fault needs your decision, so it stays.

## Use it in a script

`--fail-on error` makes the command exit with code 1 when it finds an error. Use `--fail-on warning` to stop at warnings too. Without it, the exit code is 0 whatever the check finds.

## With MCP

An AI assistant calls `ifcsheet_check_drawings` to list the faults, and `ifcsheet_fix_drawings` to apply the safe fixes. `ifcsheet_fix_drawings` is one undo step. It has a `dry_run` option that shows what would change. See [MCP](/reference/mcp/).

## If something is wrong

- **The command is not found.** Install the command line first. See [Command line](/reference/command-line/).
- **The check says there is nothing to fix, but you see a fault.** Only two kinds of fault have a safe fix. The others need you to move the item by hand in the app.
- **`--fix` does not work with `--annotate`.** `--fix` needs `--project`. Save the project from the app first.
