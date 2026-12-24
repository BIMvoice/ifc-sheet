---
"@ifc-lite/viewer": patch
---

The recovery copy of an open project no longer stops for good when the background worker that packs it is lost: after a time limit, or when the browser has no memory to hand it the model, the page packs the copy itself.
