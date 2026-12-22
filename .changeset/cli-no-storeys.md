---
"@bimvoice/ifcsheet": patch
"@ifc-lite/mcp": patch
---

A model with geometry and no building storeys is now refused for that reason: `ifcsheet build`, `check-drawings`, `drawingSetFromIfc` and the MCP set tools say it has no building storeys and name the classes of its elements. Before, they said it had no geometry. `ifcsheet_load_project` and the readiness report (`check`) say the same: the report no longer lists missing geometry for such a model, and says that no set can be laid out on it.
