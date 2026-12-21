---
"@bimvoice/ifcsheet": patch
---

`sheetGraphics` lets a view's drawing, its colours, coloured surfaces and door and window symbols go once the last sheet that draws the view is made, instead of holding every view's drawing until the whole set is done. A large model's `ifcsheet build` needs less memory while it lays out the sheets; every sheet is drawn as before.
