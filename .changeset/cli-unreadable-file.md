---
"@bimvoice/ifcsheet": patch
---

`ifcsheet` now says when a file holds no IFC data (an empty file, a text or other file named `.ifc`, a header with no entities): `ifcsheet: <file> could not be read: it holds no IFC data.` It exits with 1 and prints no stack trace. Before, it printed one and said the file had no geometry.
