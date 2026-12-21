---
"@bimvoice/ifcsheet": minor
"@ifc-lite/viewer": patch
---

A DXF writes each whole linear dimension as a DIMENSION entity instead of loose lines and text: its block draws it as the sheet does, and a dimension style in the file's units (text height, ticks, gaps, decimals, decimal sign, the factor from drawing units to the figure) lets a CAD program redraw the same figure after an edit. This holds in paper and in model units, where the style measures in metres or millimetres. A dimension a viewport cuts, and radial and angular dimensions, stay loose lines and text.
