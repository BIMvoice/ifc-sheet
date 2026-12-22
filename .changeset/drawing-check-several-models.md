---
"@bimvoice/ifcsheet": minor
---

The drawing check draws several models together (#994). `drawProjectForCheck` takes the other models open with the host (`linked`, each with the offset its ids carry; empty when the others are hidden, so the plans are drawn as the app draws several models, none scoped to one model's storeys) and `drawForCheck` takes them joined (`joinModels`): the set is laid out on all of them and every view is cut from all of them at once, an element's style, container, symbol and material read in its own model, and so are its name, its curtain panel test and its layer key for a DXF by element. The schedules still list the host model alone, said through `onLeftOut` for each one a sheet shows. `sheetGraphics` gains the `joined` option and `generateViewDrawings` a last argument for the containers and roofs of joined models. `ifcsheet check-drawings` reads one model, as before, and draws the same sheets.
