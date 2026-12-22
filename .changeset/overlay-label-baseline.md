---
"@bimvoice/ifcsheet": patch
"@ifc-lite/viewer": patch
---

Grid bubble letters, roof pitches and contour heights stand centred on their point in the PDF and DXF, as on screen. They were about 0.9 mm too high. A view's own DXF now writes them at their paper size at the view's scale, not about 1.8 mm high in the model. The SVG of a drawing places its measure, area, cloud and DXF underlay texts by their baseline.
