---
"@bimvoice/ifcsheet": patch
---

A building whose site is turned but whose walls stand square to the world (its IfcBuilding turned back against its IfcSite, or its elements written in world coordinates under a turned site) now gets plans with its walls square on the sheet and elevations that look straight at its facades. Before, the plans were turned by the site's rotation with every wall on the diagonal, and the four elevations looked at the building's corners. The walls decide when they have a direction and hold at least the walls of a small room (60 m² of wall faces); with fewer, such as one askew wall under a site whose facades are curtain walls, the site's rotation stands. A building whose walls turn with its site draws exactly as before. In the app, the 3D view's preset views (the view cube and their keys), its section cuts across X or Z and the 3D-view PDF turn the same way as the drawings.
