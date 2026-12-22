---
"@bimvoice/ifcsheet": minor
---

`ifcsheet build --dxf --dxf-layers element` (and the MCP DXF by element) writes a cut face's material hatch on its element's layer, as the app does: a brick wall's pattern HATCH is on `A-WALL-EXTR` or `A-WALL-INTR`, not on `HATCH`, and so are its strokes with `--dxf-hatches strokes`. The engine's hatch pens now carry their element's class, `IsExternal`, curtain panel and name key, one pen per subject, and like hatches join only within one subject: an external and an internal wall of one material that meet are two HATCHes, each on its wall's layer, where they were one HATCH across both. By pen the files are as before. `materialPens` takes the `element` of `elementPens` and `joinedMaterialFaces` its `split`; `ElementPens` is the type of both.
