---
"@bimvoice/ifcsheet": minor
"@ifc-lite/viewer": patch
---

A plan that draws a roof above its cut no longer draws the roof's framing as dashed lines, member by member: rafters, purlins and ridge beams (an `IfcMember` or `IfcBeam` aggregated into an `IfcRoof`, or, where that relation is missing, one within the height and over the footprint of a roof piece) are left out, and the roof outline stays. A beam below the roof, such as a downstand beam over an opening, keeps its dashed line. The app and the engine draw a plan's overhead roof through one function, `drawingWithOverheadRoof`, which replaces the exports `drawingWithRoofOutline` and `overheadRoofsOf`.
