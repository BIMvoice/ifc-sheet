---
"@bimvoice/ifcsheet": patch
---

The PDF writes each pen's lines and filled regions into a page as one string instead of one per point, so a large set's PDF holds far less while it is written. Every page draws the same: the content streams are byte for byte what they were.
