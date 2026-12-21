---
"@ifc-lite/drawing-2d": patch
---

The section cut passes by a mesh that lies wholly on one side of a plan, section or elevation plane without visiting its triangles, and no longer makes vertex objects for the triangles the plane misses. Every view cuts the whole model, and most of its meshes lie on one side, so a large model's set builds faster. The segments are the same, in the same order, to the bit; a custom plane visits every mesh as before. `SectionCutter` gains `prepare` and `cutPrepared`, which `cutSegments` and `cutMeshesStreaming` use.
