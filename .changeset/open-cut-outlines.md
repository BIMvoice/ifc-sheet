---
"@ifc-lite/drawing-2d": minor
"@bimvoice/ifcsheet": patch
---

The cut of a mesh that is not closed is filled only where its outline closes. The two ends of an open outline were joined with a straight line however far apart they were, so a wall with a face missing filled the room beside it. An outline now closes by itself, across a gap of up to 20 mm, from pieces that miss each other by up to 1 mm, or without a line that hangs loose from it or lies on it twice; the cut lines of any other outline stay and carry `unfilled: true` on `DrawingLine`, for renderers that draw cut outlines from the polygons. `PolygonBuilder.buildPolygons` takes an optional set that receives those segments. Closed meshes are cut as before. In `@bimvoice/ifcsheet`, those lines also stay at the coarse detail level and where like cuts join.
