---
'@bimvoice/ifcsheet': patch
---

A fixed window pane is blank in elevations and sections. A window with no configured type was drawn as one fixed light, and with the opening lines' apex at the handle (the default) a fixed light was crossed by an X, so every such window of a model carried an X. The joinery schedule's sketches keep the X (`elevationSymbol` takes `crossFixed`, default true).
