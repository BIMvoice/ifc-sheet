---
"@ifc-lite/viewer": patch
"@bimvoice/ifcsheet": patch
"@ifc-lite/mcp": patch
---

A structural, foundation or roof plan with nothing to draw says why, with the number of walls: LoadBearing is FALSE on all of them, or missing. "Add a drawing" does not make such a plan; `ifcsheet build` and the drawing tools of the MCP server say it of the sheet that prints blank.
