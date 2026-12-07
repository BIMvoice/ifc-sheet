---
"@bimvoice/ifcsheet": minor
"@ifc-lite/viewer": patch
---

A roof seen above a plan's cut is drawn as a drafter draws it: one dashed outline of its whole footprint, not the outline of every slab it is built of with the seams between them. A roof is an IfcRoof, what is aggregated into one, or an IfcSlab whose PredefinedType is ROOF; a roof piece the cut passes through is drawn as before, and an IfcRoof body keeps its ridges, hips and valleys. The app and the engine draw it the same way (`drawingWithRoofOutline`, `overheadRoofsOf`, `roofIdsOf`).
