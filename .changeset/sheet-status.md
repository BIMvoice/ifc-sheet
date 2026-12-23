---
"@bimvoice/ifcsheet": minor
"@ifc-lite/mcp": patch
---

A set can carry the status it is sent out with ("Preliminary", "For tender", "For construction"): `ProjectDocument.sheetStatus`, printed in a box beside the title block of every sheet, in the PDF and the DXF, clear of the drawings. `ifcsheet build --status "For tender"` prints one; without the option a `--project`'s own is printed, and `--status ""` leaves it out. The ISO 7200 title block's status cell says the same unless one is typed there. A set without a status prints as before. New exports: `readSheetStatus`, `sheetStatusLayout`, `SHEET_STATUS_LINE_MM` and `SHEET_STATUS_MAX`. The MCP server's project schema lists it.
