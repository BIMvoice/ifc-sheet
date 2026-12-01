---
"@bimvoice/ifcsheet": minor
"@ifc-lite/mcp": patch
---

Annotation beside the building prints whole. A viewport that fits its content no longer cuts its drafts to the room of the drawing, so the PDF and DXF carry the figures of level marks and the outer dimension chains, as the app's sheet does; a viewport sized by hand and a detail still cut, and no tick, triangle, arrow head or bubble is printed without its figure. "Annotate the set" moves the drawings of a sheet apart by what their annotation measures (`HeadlessAnnotateResult.sheets`), at the same scale, and names the sheets it does not fit on (`tight`). On a section the headless level marks read heights through the section's plane, as the app's do.
