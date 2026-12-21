---
"@bimvoice/ifcsheet": minor
"@ifc-lite/viewer": patch
---

A DXF writes each door's and window's symbol as a named block (`IfcDoor-<id>`, `IfcWindow-<id>`) with one INSERT on its symbol layer, in paper and model units, from the command line and the app alike. Its thin, heavy and dashed lines are in the block, joined only with each other, so a CAD user selects, moves or swaps a door as one thing and joining never runs one symbol into the next. A door two views show is two blocks. `OpeningPen` carries each shape's symbol (`owners`), and the DXF colour helpers moved to their own module (same exports).
