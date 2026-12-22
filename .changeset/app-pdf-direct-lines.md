---
"@ifc-lite/viewer": patch
"@bimvoice/ifcsheet": patch
---

The issued PDF writes a sheet's line work (the pens of the model drawing, hatch lines, fills, drafted lines) straight into the page, a pen as a few strings, instead of handing it to svg2pdf a point at a time, so issuing a large set holds far less while the PDF is written. Text, images, curves and patterns still go through svg2pdf. Every page draws the same: the same paths in the same order, with the same colours, widths, dashes, opacity, clips and layers.
