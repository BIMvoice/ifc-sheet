---
"@bimvoice/ifcsheet": minor
"@ifc-lite/mcp": minor
"@ifc-lite/viewer": patch
---

Level marks that stand close in height no longer strike through each other's text: a mark whose figure would reach the line of the mark above it takes the next line outward, and no thin line runs through the figure of a mark nearer the building. The drawing check reports the case as a new kind of fault, `text-over-level-line`.
