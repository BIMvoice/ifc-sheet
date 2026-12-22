---
"@bimvoice/ifcsheet": minor
"@ifc-lite/viewer": patch
---

A DXF's drawn lines are joined where they meet: a wall's outline is one closed polyline instead of a loose segment per edge, so it can be picked and offset as one, and the files are smaller (the set of a large model (28 sheets): 214 MB to 85 MB). The lines drawn are the same.
