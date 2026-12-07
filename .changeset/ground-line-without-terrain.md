---
"@bimvoice/ifcsheet": minor
---

The elevations of a model without terrain now stand on a ground line: one heavy line at the ground storey (the storey nearest elevation 0, else the building's lowest point), running 0.2 m past the walls on each side. `drawingWithGround` takes the ground height for it and `groundLevelY` finds it from the levels.
