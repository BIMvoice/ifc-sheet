---
"@bimvoice/ifcsheet": patch
"@ifc-lite/viewer": patch
---

A dimension figure that fits between its extension lines stays on its line when a plan is dimensioned (DIMALL, "Annotate the set"). Its width is measured as it prints, in the project's unit and decimals and the text style's face, instead of as metres with two decimals, and it needs 0.3 mm of paper to each extension line instead of 0.73 mm. The figures that fit take their places first; one crossed by another string's extension line slides along its line inside its span; the leader of a moved figure keeps clear of the other figures when it can.
