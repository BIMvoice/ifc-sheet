---
title: Open a model
description: Open one or more IFC files, or the demo project, in IfcSheet.
keywords: open, import, load, ifc, ifcx, ifczip, drag and drop, demo, architecture and structure, file
---

# Open a model

You open an IFC file, and IfcSheet lays out its drawings on sheets.

## Steps

1. Open IfcSheet. You see the start screen.
2. Do one of these:
   - Drop one or more IFC files on the box that says "Drop one or more IFC files here".
   - Select **Choose IFC files** and pick the files.
   - Select **Open a model** in the top bar.
   - Select **Demo project** in the top bar. This opens a block of flats, ground floor plus four storeys.

   ![The start screen with the drop box, the Choose IFC files button and the demo project button](/img/start.webp)

3. Wait while the model loads.
4. You see "Your drawing set is already drawn." It names the file and counts the views and sheets. Select **Open the drawing set**.

   ![The welcome screen: 11 views on 6 sheets for the demo project](/img/welcome.webp)

## What you see

A card with the file name, the number of storeys, the size of the building and the number of sheets and views. Next to it you see small pictures of the sheets, such as "A-101 Floor plans 1".

If the model lacks something, a line says "3 things to check in the model". Open it to read the list.

## Open more than one file

You can open several files at once, for example the architecture model and the structure model. Drop them on the box together. IfcSheet draws them in one set.

## Which files work

| File type | What it is |
| --- | --- |
| `.ifc` | The usual IFC file |
| `.ifcx` | The newer IFC5 file |
| `.ifczip` | An IFC file in a ZIP |

## If something is wrong

- **A message says "{name} is not an IFC file".** The file type is not on the list above. Save the model as IFC from your design program.
- **The model takes a long time.** A large model needs more time. Leave the tab open. Do not open a second model until the first has finished.
- **The sheets look empty.** The model may have no storeys or no rooms. Open "3 things to check in the model", or run `ifcsheet check` from the [command line](/reference/command-line/) to see what the IFC lacks.
