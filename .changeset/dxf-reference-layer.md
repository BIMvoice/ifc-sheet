---
"@bimvoice/ifcsheet": minor
---

A plan's section lines and elevation marks are no longer on DXF layer 0: they stand on their own drafting layer, `REFERENCE_LAYER`, written as REFERENCES by pen and as A-ANNO-SYMB by element. New exports: `REFERENCE_LAYER`, `withReferenceLayer`.
