---
"@bimvoice/ifcsheet": minor
"@ifc-lite/mcp": patch
"@ifc-lite/viewer": minor
---

Automatic dimensions follow a new version of the model. The dimensions "Annotate the set" and DIMALL placed kept the figures of the model they were placed on: after a wall moved, the sheets printed the old lengths over it. Now the ones that no longer match are measured again, in the app when a new version is loaded and in `ifcsheet build --project`, `check-drawings` and the MCP export. Dimensions drawn, moved or typed over by hand stay as they are. New: `renewDimAll`.
