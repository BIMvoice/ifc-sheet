---
"@bimvoice/ifcsheet": minor
"@ifc-lite/viewer": patch
---

A sheet with a heavy view no longer freezes the page while its lines are merged: the merge of a view of 25,000 lines or more runs in a worker. The first time such a view is drawn its linework appears a moment after the sheet; after that the sheet keeps what it shows until the new linework is ready. Issuing a set waits for every sheet's linework before it reads the sheet, and so does an export of the sheet on screen (DXF, SVG, print), so the files are the same as before, and on a large model's 28-sheet set about 1.8 s of frozen page is gone. Where a worker cannot run, or does not answer, the page merges the lines itself as before. For the engine: the merge has a numeric core, `overlapPlan` (`@bimvoice/ifcsheet/line-overlap-plan`), that `withoutOverlaps` itself runs, and `mergeAhead` and `hasMergedLines` let a merge be worked out ahead of a view's pens.
