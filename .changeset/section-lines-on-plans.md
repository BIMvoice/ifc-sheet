---
"@bimvoice/ifcsheet": minor
---

Every plan the sections cross shows where they cut. The set's Section A-A and B-B left no mark on any plan: the elevations had their marks and the sections had a sheet, but the plans never said where the cut was. A plan now draws each section's line as a chain line across the building, thick at both ends, with an arrow at each end pointing the way the section looks and the section's letter and "n / sheet" beside it. The line is derived from the section's plane when a sheet is drawn and never stored, so it follows a section that moves or is renamed, and the app, the PDF, the DXF (on the plan's drafting layer, with its own line type and weights) and `ifcsheet build` draw it from one code path (`crossReferenceMarks`). A section whose symbol the plan already carries is not drawn twice. The symbol's shapes (`sectionSymbolShapes`) now live in the engine and the app's SECTION command calls them.
