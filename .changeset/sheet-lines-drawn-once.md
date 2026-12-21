---
"@bimvoice/ifcsheet": minor
"@ifc-lite/viewer": patch
---

A segment that several lines of a drawing lie on is drawn once, in the heaviest pen: a seen or hidden line lying on a cut line, two elements sharing an edge, a roof edge met by many rafters. Before, each was its own stroke, so FZK's DXF held 787 extra copies of identical segments (15% of its segments), a stack of thin lines printed darker than its pen, and a seen line's dash or colour was lost under the cut line on top of it. The sheets, their PDF and DXF, the headless `ifcsheet build` and the drafting view's canvas all draw through the same step (`linesDrawnOnce`, new in `@bimvoice/ifcsheet`). A line restyled on its own keeps its pen.
