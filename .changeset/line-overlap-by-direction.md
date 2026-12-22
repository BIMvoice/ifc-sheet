---
"@bimvoice/ifcsheet": patch
---

Faster sheets for large models: the merge of lines drawn on one line now meets only the lines that can lie on it. On a large model (28 sheets) it took 34 s of the set and now takes 18 s, with identical drawings.
