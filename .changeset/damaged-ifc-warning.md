---
"@bimvoice/ifcsheet": minor
"@ifc-lite/parser": minor
"@ifc-lite/mcp": minor
---

A cut-off or damaged IFC file is said to be one. `ifcsheet` writes one sentence on stderr (`<file> looks cut off, so the drawings may be incomplete; export it again.`) and still draws what it could read, with the exit code it had; `ifcsheet_open_model` and `ifcsheet_generate_set` say it in their text and in `warning`; `openModel` and `drawingSetFromIfc` return it as `damage`. Before, such a file gave drawings with parts missing and nothing said so. A parsed `IfcDataStore` now carries `malformedRecordCount`, which the scan already counted.
