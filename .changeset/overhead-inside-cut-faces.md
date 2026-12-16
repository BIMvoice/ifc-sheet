---
"@ifc-lite/drawing-2d": patch
---

A plan's overhead line is left out where it lies inside a cut face, as a line behind the plane already was (#751): the ring beam and the slab edge above no longer print dashed through a cut wall. Across an opening, where nothing is cut, they are still drawn. `dropInsideCutFaces` takes an `overhead` flag for it.
