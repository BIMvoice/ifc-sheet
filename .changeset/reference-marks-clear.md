---
"@bimvoice/ifcsheet": patch
---

The elevation marks round an annotated ground plan stand clear of its dimensions. A mark ("1 / A-201" and its triangle) now keeps off every figure, dimension line, extension line and tick, in the app's sheet, the PDF, the DXF and `ifcsheet build --annotate`. It stands between two extension lines where it fits there, and otherwise past the outermost chain on its side, where the layout counts it so it stays on the paper. A plan without dimensions keeps its marks where they were.
