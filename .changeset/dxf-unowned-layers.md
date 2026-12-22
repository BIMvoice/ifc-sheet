---
"@bimvoice/ifcsheet": minor
"@ifc-lite/viewer": patch
---

DXF by element: what carries no element is on a layer named for what it is, not on the layer of the pen that draws it. The app's DXF, `ifcsheet build --dxf --dxf-layers element` and the MCP DXF tool name them alike, from one table.

- The sheet: the frame on A-ANNO-TTLB-BORD, the title block on A-ANNO-TTLB, the revision table on A-ANNO-REVS, view titles and sheet notes on A-ANNO-TITL, north arrows and scale bars on A-ANNO-NRTH, a legend on A-ANNO-LEGN, a schedule on A-ANNO-SCHD (its symbols on A-ANNO-SCHD-SYMB), the key plan on A-ANNO-KEYP.
- Marks with no element: a hatch no element owns on A-ANNO-PATT, an opening symbol of no class on A-ANNO-SYMB-OPNG, a colour scheme's fill of no class on A-AREA-PATT.
- The building: the grid on A-GRID, a membrane on A-DETL-MEMB, the roof drawn over a plan on A-ROOF-OTLN.
- A site plan: the road on C-ROAD, the building's footprint on C-BLDG, the setbacks on C-PROP-SBCK, the site balance on C-ANNO-SCHD, the contour labels on C-TOPO-TEXT.
- As before: the section and elevation marks and what is drafted on the layer "0" on A-ANNO-SYMB, dimensions, texts and drafted hatches on A-ANNO-DIMS, -TEXT and -PATT.

Still on a pen's layer by element:

- A line or a cut face the drawing has no element for (CUT, SEEN, HIDDEN, FILL), because nothing says what it belongs to, and SHEET for what a sheet draws with no tag.
- An element whose class the standard has no row for (a ramp, a pile, a chimney): its cut, seen and hidden lines as before, and its hatch, symbol and colour beside them on HATCH, SYMBOLS and COLOUR, not on the layers of what has no element.
- A road drawing's own layers (C-ROAD-AXIS, C-ROAD-TEXT, ...), written as they are.

A layer that is not a pen's keeps its name, whatever the name: a drafting layer a person named "Grid", "frame" or "Hatch" stays that layer, and in the app's DXF a DXF underlay's lines keep the layers of their file (ROAD, HATCH, LEGEND). `ifcsheet build --dxf` writes an underlay's lines on SHEET, as before.

By pen, and with a project's own CAD layer rules, the files are as they were.
