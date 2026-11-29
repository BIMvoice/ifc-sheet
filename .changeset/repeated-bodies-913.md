---
"@ifc-lite/drawing-2d": patch
---

A model of repeated parts draws a plan or an elevation in about half the time or less (Refs #913): copies of one body are outlined, clipped and read for their own surface's depth once, and the hidden-line raster skips triangles that hold no pixel's centre.
