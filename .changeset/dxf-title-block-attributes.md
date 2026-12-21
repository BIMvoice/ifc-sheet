---
"@bimvoice/ifcsheet": minor
"@ifc-lite/viewer": patch
---

A paper DXF writes the title block as one block, `TITLEBLOCK`, at the sheet's origin, with each field's value an attribute (ATTDEF in the block, ATTRIB on its INSERT) tagged by the field it shows: `SHEETNUMBER`, `SHEETNAME`, `SCALE`, `DATE`, `PROJECT` and the rest. A CAD user edits the sheet number or the date in place, and the captions are plain text in the block. The command line and the app write it alike. `titleBlockField` names a cell's field; `DxfR2000` gains `inBlock`, `attribute` and `insertBlock`. Each level mark, section mark and elevation mark is likewise one block (`LEVEL-1`, `SECTION-1`, `ELEVATION-1`, named by kind and order so two exports of one model are the same file): a level's figure is its `LEVEL` attribute, a section's letters its `SECTION` attributes and its sheet reference (`1 / A-301`) its `REFERENCE` attributes, an elevation mark's reference its `ELEVATION` attribute, on paper and in model units. `dxfMarkOf`, `dxfMarkTag`, `dxfMarkField` and `dxfMarkNames` group a sheet's drafts into marks for both writers.
