---
"@bimvoice/ifcsheet": minor
"@ifc-lite/viewer": patch
---

A structural plan no longer comes out blank when the model does not say which walls bear. It drew only walls whose LoadBearing is TRUE, and many models state it on none. Now, when no wall of the loaded models is stated TRUE, the plan draws every wall that says nothing; a wall stated FALSE stays out. "What is missing" and `ifcsheet check` say so for a project with a structural plan, and say when every wall is stated FALSE.
