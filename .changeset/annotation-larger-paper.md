---
"@bimvoice/ifcsheet": minor
"@ifc-lite/mcp": patch
---

A set the layout put on paper it chose itself (`DefaultSet.paperChosen`) goes to a larger paper when its annotation does not fit: the sheets of the group step to the smallest larger paper that holds every one of them, at the same scale and with the same numbers, names and reference marks (`HeadlessAnnotateResult.papers`, `paperStepNote`). `ifcsheet build --annotate` says so, `drawingSetFromIfc` gives `papers` and the MCP tool `ifcsheet_annotate` gives `larger_papers`. The paper of a set template, a project or a sheet template is kept, as is a sheet arranged by hand.
