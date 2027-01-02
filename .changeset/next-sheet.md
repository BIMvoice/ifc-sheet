---
"@bimvoice/ifcsheet": minor
"@ifc-lite/mcp": patch
"@ifc-lite/viewer": patch
---

Drawings that do not fit their sheet with their annotation go on a next sheet of the same series, at the same scale and on the same paper, where they were printed over each other. It applies where the paper is the project's own and to a room's interior elevations, in the app and in `ifcsheet build --annotate`, which both say so. A sheet arranged by hand, a grid of drawings, a book, a permit and a set from a template keep their sheets. A detail's mark names the sheet its detail went on to.
