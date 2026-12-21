---
"@ifc-lite/viewer": patch
---

The same model gives the same drawing every time: a view is cut from the model's meshes in the model's order, not in the order the geometry workers happened to finish them, so two issues of one set no longer differ in how fills are painted and overlapping lines join.
