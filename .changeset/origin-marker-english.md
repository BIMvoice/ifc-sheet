---
"@bimvoice/ifcsheet": patch
"@ifc-lite/viewer": patch
---

A plan no longer draws the helper objects "origin" and "geo-reference" that buildingSMART's sample models carry beside the building. Section lines, references and the drawing's title stay by the house instead of reaching out to them, which could run into the sheet's frame. The 3D view still shows them.
