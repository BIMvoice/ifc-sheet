---
"@bimvoice/ifcsheet": patch
---

A building whose site is turned but whose walls stand square to the world (its IfcBuilding turned back against its IfcSite, or its elements written in world coordinates under a turned site) now gets plans with its walls square on the sheet and elevations that look straight at its facades. Before, the plans were turned by the site's rotation with every wall on the diagonal, and the four elevations looked at the building's corners. The walls' direction decides when they have one; the site's rotation is used when they give none, and a building whose walls turn with its site draws exactly as before.
