---
'@bimvoice/ifcsheet': minor
---

A building turned in its geometry rather than its placement (ISSUE_034 HouseZ: walls 31.5 degrees off the world's axes, every placement square) is drawn square to the paper. The building's axis is the site's placement rotation when the file states one, else the direction its walls run, a quarter-turn histogram of the wall faces weighted by area (`buildingRotationOf`); the app reads the same. The starting set's elevations of a turned building look straight at its facades, each on a custom plane stored like a section's (`ElevationProjectView.plane`, made by `elevationDefaults`) and named for the compass point its facade faces; the plan's elevation marks follow those planes; the proposed sections are measured in the building's square frame (`ProposalInput.turn`, `turnedFootprintLookup`) and cut along its walls. The north arrow still points to true north. A model already square to the world draws exactly as before.
