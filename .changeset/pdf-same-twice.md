---
"@ifc-lite/drawing-2d": minor
"@bimvoice/ifcsheet": minor
"@ifc-lite/viewer": patch
---

The same model gives the same PDF. Issuing a project twice, or building a set twice, now writes the same file byte for byte once its creation date and file identifier are given; those two are the only bytes left that differ.

- `Drawing2DGenerator.generate` orders the meshes and profiles of one element by their geometry (where they stand, their size, their colour, then their numbers), not by which came first. Before, two meshes of one element kept the order a loader delivered them in, so an element's lines could merge from another first line and a dashed line be split another way. `inElementOrder` is exported.
- `wallAxisRotation` adds the wall faces up by element. Before, the same walls in another mesh order gave a rotation that differed in its last digit, and with it every point of a plan drawn square to the building.
- `sheetGraphics` and `generateViewDrawings` take their meshes by element, so door and window symbols, coloured surfaces and colour schemes come out the same from meshes in any order.
- `exportPdf` takes `created` and `fileId`, and writes `created` in UTC, so the same moment is the same text in any time zone. `ifcsheet build` reads both from `SOURCE_DATE_EPOCH`, and with it set dates the starting set's title blocks and a handover's `{date}` by it too: two builds on different days, on machines in different time zones, are the same bytes. A value that is not a whole number of seconds up to the end of 2037 is ignored with one warning on stderr. The app's issued PDF takes `fileId` beside `created`, and its sheets read the model's meshes, a site plan's terrain included, in the model's order.
- A NaN among an element's numbers has a fixed place in `inElementOrder` (before every number), and two meshes that differ only in their material are told apart, so the order is the same for every arrival order.

A drawing can change where an element has more than one mesh, or where a model's elements are not numbered in the order the file lists them: which of two tied lines is kept, and which way a merged line runs. Annotating a set chooses room dimensions in that order too, so the same ones come out from the meshes in any order; on a model whose meshes loaded in another order, some rooms get their dimensions on other sides or other rooms (bloc-p4: one more per plan).
