---
"@bimvoice/ifcsheet": patch
---

Room tags on a section keep off the cut. TAGALL on a section knew no cut, so tags stood over cut walls and slabs (bloc-p4 sheet A-301: 8 faults from `ifcsheet check-drawings`, now 0). The tag now moves inside the room's section outline off the cut, else beside it with a leader, as on a plan. `TagAllDrafts` gains `cutElements`.
