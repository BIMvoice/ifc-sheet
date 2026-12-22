---
"@bimvoice/ifcsheet": patch
---

A schedule placed on a sheet is on the schedule's DXF layer from the command line too (`SCHEDULE`, and `A-ANNO-SCHD` by element), as on the app's sheet: its rules and texts were on the sheet's own layer (`A-ANNO-MISC`). `SheetStroke` has an optional `layer`, and `SheetText.layer` can be `SCHEDULE`.
