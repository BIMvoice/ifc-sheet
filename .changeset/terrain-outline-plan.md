---
"@ifc-lite/drawing-2d": minor
---

A floor plan now draws a site's terrain by its outline (holes included) and its real breaks in slope. The strokes where the ground is cut up into pieces, such as the four diagonals at the corners of AC20-FZK-Haus, are gone. A site of any size draws (a large one threw a RangeError), a side two patches of ground split differently is no longer drawn as their rim, and a plot far wider than the building no longer coarsens the building's hidden lines. New export: `isSiteType`.
