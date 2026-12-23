---
"@bimvoice/ifcsheet": patch
"@ifc-lite/viewer": patch
---

A PDF page for paper longer than 5,080 mm is no longer cut at that length: it is written at its true size (PDF `/UserUnit`). The bookmarks and document title of the engine's PDF (`ifcsheet build`, MCP) no longer garble letters such as č.
