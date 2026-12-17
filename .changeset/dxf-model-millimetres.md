---
"@bimvoice/ifcsheet": minor
---

A sheet's DXF can be written in model millimetres (#1078): `--dxf-units model-mm`, and "Model 1:1 (mm)" in the app. Each view is at its true size in millimetres, so a 10 m wall is 10000 drawing units, with `$INSUNITS` 4. Text heights and line-type patterns are scaled with it, and nothing needs scaling in the CAD program. The engine's model-unit files now also scale line-type patterns to the view, as the app's always have, so a dash is no longer written at its paper length in metres. New `isModelUnits`, `modelUnitsPerMetre` and `frameInUnits`. The paper and model-metre exports are unchanged.
