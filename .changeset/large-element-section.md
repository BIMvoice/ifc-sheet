---
"@ifc-lite/drawing-2d": minor
"@bimvoice/ifcsheet": patch
---

A section through one very large element no longer stalls the drawing for minutes. Cut segments are chained into polygons through a grid of their ends instead of a scan of every segment per step, loops are nested without testing every pair, the generator builds the cut's polygons once instead of twice (new `SectionCutter.cutSegments`), and the chaining calls the `onTick` heartbeat at every step, so the viewer's drawing worker is no longer taken for dead on it (#863). The drawn output is unchanged.
