---
'@bimvoice/ifcsheet': minor
---

The glass panes of windows in an elevation or section can carry a colour or a hatch pattern (blank by default), and the opening lines of doors and windows there can be switched off. A drawing or view template sets the panes through the Windows category (`paneFill`, `paneHatch`, `paneHatchScale`) and the switch through `elevationOpeningLines`. A window with a joinery type has its panes from its symbol's lights; a window without one has them from the translucent glass of its mesh. A pane is cut to what lies in front of it. `panePaintOf`, `paneGeometry`, `panesOnSheet` and `elevationSymbolOptions` are the one geometry the app and the headless PDF, SVG and DXF draw.
