---
"@bimvoice/ifcsheet": patch
"@ifc-lite/viewer": patch
---

A door's or window's DXF block is named by its GlobalId (`IfcDoor-<GlobalId>`), not by the renderer's id, so a re-export after a model update keeps every block's name. `OpeningSymbol` carries the `globalId` its maker knew.
