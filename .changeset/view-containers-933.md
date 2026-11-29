---
'@bimvoice/ifcsheet': minor
---

A view can be limited to spatial containers (`graphics.containers`, by GlobalId): the rule that says what a container shows, read and written with the project (#933). `ifcsheet build` does not apply the limit yet and says so for each such view (`containerFilterWarning`).
