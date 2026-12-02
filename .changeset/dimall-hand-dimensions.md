---
"@bimvoice/ifcsheet": patch
---

DIMALL and "Annotate the set" no longer dimension a span the plan already measures (#967). A dimension drawn by hand, or one of DIMALL's own that was moved or edited, counts for the span it measures when its two ends lie on the same two points along the string (within 1 cm) and its line stands outside the building on that side. A string whose every span is measured is skipped; a string partly measured adds only its missing spans, and stands a step further out wherever its line would lie over a dimension already there. A room's clear width measured by hand inside the room is not drawn again, and a new room dimension keeps clear of an earlier run's one that the model no longer gives. Hand work is never moved or deleted; a plan with no dimensions gets the same dimensions as before.
