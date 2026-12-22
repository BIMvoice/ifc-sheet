---
"@bimvoice/ifcsheet": minor
"@ifc-lite/mcp": patch
---

Door and window tags on elevations and sections (#1028). TAGALL, and so "Annotate the set", `ifcsheet build --annotate` and the MCP tool `ifcsheet_annotate`, places one mark for each door and window an elevation or a section shows: the ones it cuts and the ones whose face it sees, not one that only hidden lines reach or one seen edge-on. Each mark is the plan's own label, beside its element, clear of the other doors and windows, of what the view cuts and of the tags already there; a second run adds none. `planTagAll` with `onPlan: false` now reads its `targets` (the elements of the view's drawing) for them; plans are tagged as before.

A door or window the model gives no mark is numbered once for the set: an elevation or a section shows the number its plan gave it (`TagAllDrafts.setDrafts`, the drafts of every view), and numbers afresh, past the highest number in the set, only an element no view has numbered.

A tag of an element with no outline in the view (a room on a section) is no longer drawn as a leader whatever its type's leader option (`AnnotationType.tagLeader`) says. Opening a project changes no tag: one saved as a leader is read and drawn as it was. In the app it takes the text form its type asks for (`never`, `displaced`) the first time it is edited, in that edit's undo step, and only when the text form can hold it; a leader with an elbow stays a leader.
