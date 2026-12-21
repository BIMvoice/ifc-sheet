---
"@bimvoice/ifcsheet": minor
"@ifc-lite/viewer": minor
---

The app runs the drawing check (#994). Under "What is missing", "Check the drawings" lists the drafting faults of the project's sheets by sheet, each with its kind, its place on the paper in millimetres and the texts involved; a click goes to the annotation, and "Fix the safe ones" applies the safe fixes as one undo step. It is the engine's `checkDrawings` and `fixDrawings`, on sheets the engine draws from the project the app would save and the model it has open, so the app lists what `ifcsheet check-drawings <model> --project <file>` lists. It reads one model: with several open it says so. The engine gains the entry `@bimvoice/ifcsheet/drawing-check-run` (`drawForCheck`, `drawProjectForCheck`, `readCheckProject`, `modelOfStores`: the sheets the check reads, drawn from a model that is already open, with no file read), which `ifcsheet check-drawings` now draws through.
