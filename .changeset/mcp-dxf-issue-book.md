---
"@ifc-lite/mcp": minor
---

`ifcsheet_export_dxf` and `ifcsheet_issue_set` take the optional `book` that `ifcsheet_export_pdf` takes: with it the DXFs, the PDF, `register.csv`, the schedules and `handover.zip` hold only that book's sheets (the drawing register first, "Page n/m" in the built-in title block), as `ifcsheet build --book --dxf` and `--handover` cut them. An unknown book or one with no sheet is refused in the same words. The stored set is not changed.
