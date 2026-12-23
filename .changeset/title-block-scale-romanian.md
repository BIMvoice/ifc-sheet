---
"@bimvoice/ifcsheet": patch
"@ifc-lite/mcp": patch
---

A Romanian title block says "Conform indicațiilor" on a sheet whose drawings differ in scale, where the engine wrote "As indicated". The MCP server's sheets of a project that records Romanian now have Romanian title block captions, dates and scale bar figures, as `ifcsheet build --project` prints them.
