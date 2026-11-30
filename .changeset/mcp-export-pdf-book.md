---
"@bimvoice/ifcsheet": patch
"@ifc-lite/mcp": minor
---

`ifcsheet_export_pdf` takes an optional `book`: the name of a book of the loaded project. It prints the book as `ifcsheet build --book` does (the drawing register first, the book's sheets in its order, "Page n/m" in the built-in title block, sheet numbers unchanged) and refuses an unknown book or one with no sheet in the same words. The cut moved into the engine (`cutToBook`, `withBookPages`) so the command line and the tool share it.
