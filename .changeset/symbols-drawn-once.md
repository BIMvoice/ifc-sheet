---
"@bimvoice/ifcsheet": minor
"@ifc-lite/viewer": patch
---

A door or window symbol's line is drawn once: a leaf or jamb line lying on a wall's cut or seen line gives way to it, two symbols on one line draw it once (two doors at one place swing on one arc), and a hidden line under a symbol's solid line goes. A symbol's closed frame is kept whole even where it lies on a wall line: in a DXF by element it is the window's or door's one object on its own layer. The engine's sheets and the app's sheet, their PDF and DXF, draw the same (`shapesOffLines`, `coverLinesOf`, `withoutHiddenOnShapes`, new in `@bimvoice/ifcsheet`).
