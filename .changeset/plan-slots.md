---
"@bimvoice/ifcsheet": minor
"@ifc-lite/mcp": patch
---

A sheet of plans keeps room for what its plans draw, not the whole building: a floor much smaller than the building no longer sits in a large empty frame. The plans of one sheet share their room and centre, so they stay in line; scale, paper and sheets stay as laid. New: `withPlanSlots`, `awaitsPlanSlots`, `drawnBoundsOf`, and a viewport's optional `room`.
