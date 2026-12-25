---
"@bimvoice/ifcsheet": minor
"@ifc-lite/viewer": patch
---

Dimension strings round a plan measure the walls and not their plaster: a finish modelled as a wall of its own no longer adds figures of 0.02 to 0.19. Balcony recesses on one line are each measured to their own corners. The same length prints the same figure on every side of the building.
