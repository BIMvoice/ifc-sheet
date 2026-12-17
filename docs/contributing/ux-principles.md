# UX principles

How IfcSheet should feel to use. A change to the interface is checked against this page: the questions under each principle are the review. The direction behind it is #168.

IfcSheet is not modelled on AutoCAD. Drawing sets from IFC are a chance to design the work for today, not to repeat the command-line workflow of the 1980s. People who want that way of working get it as an option (the last principle); nobody else meets it.

## The model does the work first

A complete, sensible drawing set exists the moment a model opens. People correct and refine; they do not build from nothing.

- Does the change make something that used to be built by hand appear by itself, with a sensible default?
- When the default is wrong, can it be corrected in place, without starting over?

## Direct manipulation over commands

Select, drag, resize and drop on the sheet. Actions appear where you are (on hover or on selection), not behind a typed command.

- Can the action be done on the thing itself, where it is?
- Is the command line a second way in, never the only one?

## Ask for what you want

A command palette that understands plain words ("section through the stair", "renumber the A-200s"). The same actions are open to AI agents through the CLI and MCP.

- Can the action be found in the palette by the words a person would use?
- Is there a CLI or MCP path that does the same through the same code?

## No modes you can get stuck in

Every state shows how to finish it. Nothing depends on Esc or Enter.

- Does every tool show, on screen, how to finish or leave it?
- Can it be finished with the mouse alone?

## Instant feedback

A live preview before anything is committed. Everything can be undone, bulk changes included.

- Does the person see the result before it happens?
- Does one undo take back the whole change, however many elements it touched?

## Yours to shape

Custom shortcuts and presets, saved and shared as a file.

- If the change adds a shortcut or a setting, can a person change it and take it to another machine?

## AutoCAD mode as an option, never the default

For people who want the familiar way, one switch turns on an emulation: the command line with typed aliases (L, PL, DIM, CO, M…), Enter to repeat, Esc to cancel, F8 for ortho, typed coordinates and distances. It is off by default, and both ways share the same actions underneath.

- Does the change work the same with AutoCAD mode off and on?
- Does it add no second code path for the AutoCAD way?

## Calm and readable

Few panels, plain words, the drawing first.

- Does the change add a panel, a button or a word the person has to read? Could it be left out?
- Is the drawing still the largest thing on the screen?
