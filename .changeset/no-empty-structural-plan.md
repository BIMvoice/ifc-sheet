---
"@ifc-lite/viewer": patch
---

"Add a drawing" no longer makes an empty structural, foundation or roof plan. When the model has nothing for the plan to draw, for example because it marks every wall and slab as not load-bearing, no plan is made and the panel says why.
