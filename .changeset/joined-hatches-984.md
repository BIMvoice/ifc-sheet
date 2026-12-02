---
"@bimvoice/ifcsheet": minor
---

`@bimvoice/ifcsheet/hatch` gains the hatches made from cut faces (#984, #985, #988): `cutHatchAt` (one hatch over the joined cut elements at a point, or every cut face of its material, as the union of their faces with holes kept), `rebuildCutHatch` (the same hatch over the faces a new drawing cuts), `touchingHatches`, `cutFacesOf` and the params a hatch records its source in (`hatchSourceParams`, `hatchSourceOf`).
