---
"@ifc-lite/drawing-2d": minor
"@bimvoice/ifcsheet": minor
"@ifc-lite/viewer": patch
---

The same model gives the same PDF. Issuing a project twice, or building a set twice, now writes the same file byte for byte once its creation date and file identifier are given; those two are the only bytes left that differ.

- `Drawing2DGenerator.generate` orders the meshes and profiles of one element by their geometry (where they stand, their size, their colour, then their numbers), not by which came first. Before, two meshes of one element kept the order a loader delivered them in, so an element's lines could merge from another first line and a dashed line be split another way. `inElementOrder` is exported.
- `wallAxisRotation` adds the wall faces up by element. Before, the same walls in another mesh order gave a rotation that differed in its last digit, and with it every point of a plan drawn square to the building.
- `sheetGraphics` and `generateViewDrawings` take their meshes by element, so door and window symbols, coloured surfaces and colour schemes come out the same from meshes in any order.
- `exportPdf` takes `created` and `fileId`. `ifcsheet build` reads both from `SOURCE_DATE_EPOCH`. The app's issued PDF takes `fileId` beside `created`, and its sheets read the model's meshes in the model's order.

A drawing can change where an element has more than one mesh, or where a model's elements are not numbered in the order the file lists them: which of two tied lines is kept, and which way a merged line runs.
