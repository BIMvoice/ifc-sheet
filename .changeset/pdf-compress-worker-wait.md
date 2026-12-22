---
"@ifc-lite/viewer": patch
---

Issuing a set as PDF can no longer be held for good by the worker that compresses its pages: a worker that stops answering, with no error, is given up after 10 s and the page compresses the rest itself, writing the same file; and Cancel now ends the issue while it waits for the worker's last answers, where before it could not.
