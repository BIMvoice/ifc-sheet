---
"@bimvoice/ifcsheet": patch
"@ifc-lite/viewer": patch
---

The window schedule prints the sill heights the model has, instead of a dash. A height is measured from the window's body above the floor of its storey and marked with "≈"; a type whose windows stand at different heights lists them ("≈ 800 / 950"). A sill typed in by hand is printed as it was.

A group of doors of one size prints how many are hinged on each side ("right 3 / left 2 / not known 1") where it said "hinges right + hinges left"; the exported table has the same.
