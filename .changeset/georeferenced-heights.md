---
"@bimvoice/ifcsheet": patch
"@ifc-lite/viewer": patch
---

Heights of a model far from the origin print as the model's own. The geometry pass moves such a model by an offset that has a height too, and two drawings read heights in the moved frame: the contours of a site plan were cut and labelled at that frame's heights (a site at 450 m labelled 0.50, 1.00), and the level marks on elevations and sections printed each storey less the offset's height. Both now add the offset back, the level marks through `levelMarkAt` and the contours through `withModelContours`, in the app, in `ifcsheet build` and in the PDF and DXF exports. A model near the origin prints exactly as before.
