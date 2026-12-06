---
"@bimvoice/ifcsheet": patch
---

A foundation plan no longer draws the whole ground floor dashed. A plan sees overhead only up to where the storey above its own level begins, even when that storey reaches under the cut (a column standing on the foundations, a thick floor build-up). New in the layout exports: `planLevelFloors`, the plan's level floor and the next one up, which `planProjectionBands` takes as `levelFloors`.
