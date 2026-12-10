---
"@bimvoice/ifcsheet": patch
---

An elevation or section no longer draws a door or window symbol through a column, beam or frame that stands wholly in front of it: the symbol's lines are cut where that element covers them, as the drawing's own lines already were. The windows behind the IfcColumn frame of the BIMcollab sample's north elevation were drawn straight through its members. A window's own wall, its reveals and anything else reaching back to the window's depth do not cut its symbol, so the FZK house and bloc-p4 sheets are unchanged.
