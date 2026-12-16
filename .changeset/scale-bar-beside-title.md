---
"@bimvoice/ifcsheet": patch
---

A view's scale bar stands on its title's line, after the title, or under it when the line is full, never over the drawing: on an elevation it was drawn across the facade. New `titleScaleBar`, which the app's sheets call too. A set template's viewport that asks for a scale bar keeps the room under its drawing that a bar under the title needs (`barTitleRoom`), so it stays a whole gap clear of the drawing below; a viewport without one keeps 12 mm.
