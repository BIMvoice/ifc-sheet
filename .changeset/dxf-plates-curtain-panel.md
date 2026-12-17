---
"@bimvoice/ifcsheet": patch
---

By element, a plate goes on A-GLAZ-CURT only when it is a curtain wall panel: its own or its type's PredefinedType is CURTAIN_PANEL, or it is aggregated into an IfcCurtainWall (`curtainPanelIdsOf`). Any other plate, a steel SHEET among them, goes on the generic layer X-ELEM. An IfcPlate is not a curtain panel by definition.
