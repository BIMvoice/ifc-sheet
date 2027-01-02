---
"@bimvoice/ifcsheet": minor
"@ifc-lite/viewer": patch
"@ifc-lite/mcp": patch
---

The standard title block prints the phase and the project number: each takes a cell beside the sheet title once somebody types it, or chooses where in the model it is read, in the app, the PDF and the command line. They could be typed and were printed nowhere. A filled field that the layout in use has no place for says so in the form. Undo after making a detail or a section takes back its sheet with it: the sheet used to stay, empty, and the next undo took back title block values typed before. `withBookPages` no longer takes a language.
