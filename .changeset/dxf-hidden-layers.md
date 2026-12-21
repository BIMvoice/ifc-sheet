---
"@bimvoice/ifcsheet": patch
---

DXF by element: an element's hidden lines go on its layer's `-HIDD` twin (A-WALL-EXTR-HIDD, A-FLOR-HIDD...), so its own layer takes its seen pen and its lines draw BYLAYER, instead of the layer taking the dashed hidden pen and every other line overriding it.
