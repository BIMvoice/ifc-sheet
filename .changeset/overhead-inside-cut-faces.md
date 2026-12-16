---
"@ifc-lite/drawing-2d": minor
"@bimvoice/ifcsheet": patch
---

A plan's overhead lines, such as a ring beam or the slab edge above, are no longer drawn dashed through the cut walls the view shows. New `withoutOverheadInCutFaces`, applied after the view's filter, so a wall a structural plan hides hides no beam.
