---
"@bimvoice/ifcsheet": minor
"@ifc-lite/mcp": minor
---

A check of drawing quality (#994). `ifcsheet check-drawings <model> [--project f] [--annotate] [--fail-on error|warning] [--json]` and the read-only MCP tool `ifcsheet_check_drawings` list the drafting faults on the printed sheets: a text over another text, over another dimension's line or over a cut face's outline, the annotation of one view over its neighbour's drawing, anything outside the frame or over the title block, ticks or a level triangle without their figure, a figure far from its line, a text under 1.8 mm. Each fault has its sheet, kind, severity, place on the paper in millimetres and the entities involved; no fix is applied yet. The engine gains `checkDrawings`, `countFaults` and `describeDrawingFault`, and the strokes and texts of a drafted entity on a `SheetGraphic` carry a `ref` (its id, view and kind).
