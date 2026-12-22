---
"@bimvoice/ifcsheet": patch
"@ifc-lite/viewer": patch
---

Drawing the sheets of a large model repeats less work, and draws exactly what it drew. The merge of lines that lie on one line (`line-overlap.ts`) reads each cell's lists straight through and puts only the lines on the line asked about in order, where it merged every list of every cell by registration order. A plan's door and window symbols read each mesh's height range once, group the model's meshes by element once per mesh list, and project a host wall once for all its doors and windows, where each opening projected its wall again. An elevation finds the window and door boxes a triangle can cover through a grid, not through every box. In the app, a view's styler is held on the drawing's lines, so a copy of the drawing fitted to other bounds shares it and the lines are merged once, not once per copy.
