---
"@ifc-lite/drawing-2d": patch
---

`Drawing2DGenerator.generate` gives the same drawing whatever order its meshes and profiles come in. It works through them by element (model index, then express id, an element's own meshes in the order they came), so where two meshes tie (the pixel at equal depth, the body a copy is outlined from, the order cut faces and lines come out in) the same one wins every time. Before, a section of FZK-Haus had 655 lines from its elements in reverse against 652. Meshes already in that order draw exactly as before.
