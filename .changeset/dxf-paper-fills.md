---
"@bimvoice/ifcsheet": patch
---

A paper DXF now carries the grey cut fills (poché) its PDF page draws, as solid hatches: on FILL by pen, on the element's own layer by element. A DXF declares a layer only when something is written on it, so empty LEGEND and SITE-SYMBOLS layers are gone.
