---
'@bimvoice/ifcsheet': minor
---

`ifcsheet build`, the annotate commands and MCP now draw a view limited to spatial containers (#933) limited, as the app does: the elements outside the containers are left out before the drawing is cut, and the door and window symbols, contours, rooms and surfaces follow. The warning `containerFilterWarning` and the `onViewWarning` option are gone. New: `containerIndexOf`, `meshesOfView`, `containerHiddenMeshIds`.
