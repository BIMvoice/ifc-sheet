---
"@bimvoice/ifcsheet": patch
---

In a DXF in model units, each viewport's dashed lines are drawn at that viewport's own scale. The line types are defined once at the first viewport's scale, and the entities of a viewport at another scale carry their own line-type scale (group code 48). Before, a 1:100 view on a sheet whose first view was 1:50 drew its dashes half as long as they should be. `DxfR2000` gains `setEntityLineTypeScale`.
