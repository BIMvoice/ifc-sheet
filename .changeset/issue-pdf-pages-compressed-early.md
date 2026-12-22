---
"@ifc-lite/viewer": patch
---

Issuing a large set as PDF no longer holds the page at the end: each page is compressed as soon as it is drawn, a slice at a time, and the page answers between a sheet's layers. The PDF reads the same, page for page.
