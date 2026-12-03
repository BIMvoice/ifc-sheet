---
"@bimvoice/ifcsheet": minor
---

A dimension style chooses the leader of a figure moved off its dimension line: straight (as before), an arc that leaves the dimension line square to it and curves to the figure, or none (`DimStyle.figureLeader`, per dimension `o.figureLeader`). Its extension lines either start a gap from the object (as before) or run a set paper length from the dimension line toward the object (`extMode: 'fixed'`, `extLength`; without a length, as long as the overshoot). The sheet, the PDF and the DXF draw them alike; the DXF writes an arc leader as one ARC entity, and "Dimension all" places figures against the leader shape the style draws. Styles saved before keep straight leaders and extension lines from the object.
