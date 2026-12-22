---
"@bimvoice/ifcsheet": patch
"@ifc-lite/mcp": patch
---

A model with geometry and no building storeys is now refused for that reason: `ifcsheet build`, `check-drawings`, `drawingSetFromIfc` and the MCP set tools say it has no building storeys and name the classes of its elements. Before, they said it had no geometry.
