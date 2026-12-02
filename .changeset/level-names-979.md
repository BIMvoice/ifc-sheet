---
"@bimvoice/ifcsheet": minor
"@ifc-lite/mcp": patch
---

Level marks in elevations and sections print the name of their IfcBuildingStorey after the figure ("+2.70 Dachgeschoss"), read from the model when the sheet is drawn, so a renamed storey follows. A level mark has a new `showName` flag, a view has a new `levelNames` switch (true names every mark of the view, false none, absent each mark by its own flag), and `SheetAnnotations` takes the project's `levels`. LEVELALL (and `ifcsheet build --annotate`) places marks with names and widens their reach to hold them; marks too close in height to stand side by side take the next line outward. Marks saved before this print what they printed, unless their view switches names on.
