---
"@bimvoice/ifcsheet": minor
"@ifc-lite/mcp": patch
---

Door and window tags on elevations and sections (#1028). TAGALL, and so "Annotate the set", `ifcsheet build --annotate` and the MCP tool `ifcsheet_annotate`, places one mark for each door and window an elevation or a section shows: the ones it cuts and the ones whose face it sees, not one that only hidden lines reach or one seen edge-on. Each mark is the plan's own label, beside its element, clear of the other doors and windows, of what the view cuts and of the tags already there; a second run adds none. `planTagAll` with `onPlan: false` now reads its `targets` (the elements of the view's drawing) for them; plans are tagged as before.

A tag type's leader option (`AnnotationType.tagLeader`) now decides for every tag stamped with the type: a tag drawn as a leader before its type said `never` or `displaced` takes the text form and loses or keeps its leader by where it stands, and a tag of an element with no outline in the view is no longer drawn as a leader whatever its type says.
