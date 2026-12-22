---
"@bimvoice/ifcsheet": minor
"@ifc-lite/viewer": patch
---

A DXF writes each whole radius, diameter and angular dimension as a DIMENSION entity instead of loose lines and text, as it does the linear ones: its block draws it as the sheet does, and a CAD program knows its centre, the point on the circle or the two legs of the angle. The figure is kept as the dimension's text, so it reads as on the sheet. A dimension a viewport cuts stays loose lines and text.
