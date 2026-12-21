---
"@ifc-lite/viewer": patch
---

Issuing a set can draw each sheet's paper in slices (`captureSheets({ paper: 'sliced' })`, off by default): the same sheet components, with a viewport's styled drawing, pens and symbols worked out between renders, a turn of the page between two steps, and the pens' path data kept out of the page and put back in the SVG text. The text is the same as the one React draws in one transition; a DXF issue keeps the one transition.
