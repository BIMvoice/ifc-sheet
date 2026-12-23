---
"@bimvoice/ifcsheet": minor
"@ifc-lite/mcp": patch
"@ifc-lite/parser": patch
---

`ifcsheet` and the MCP server's drawing-set tools open an `.ifczip` as the model it holds, as the app does; they refused it as holding no IFC data. A zip with no model, with several, damaged, or too large once unpacked is refused in one sentence. The hosted endpoint's size limit holds for the unpacked model. The parser now checks the model against the zip's own checksum, so a damaged `.ifczip` that used to load with wrong data is refused, in the app too.
