---
"@bimvoice/ifcsheet": minor
---

The hatch library has a paired brick cut (`BRICKCUT2`: two 45 degree lines, larger than steel) and a concrete (`CONCRETE2`) whose triangles and dots vary in size, angle and place on a tile of 56 units (about 1.1 m at its default scale), the same on screen, in SVG, PDF and DXF. `BRICKCUT` and `CONCRETE` are kept exactly as they were, found by name, so a saved project draws what it drew; the picker offers the new ones. Each built-in pattern has its own default scale and angle (`hatchDefaults`, `hatchAfterPatternChange`, the table `HATCH_DEFAULTS`), used when a pattern is chosen.
