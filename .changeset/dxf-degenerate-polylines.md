---
'@bimvoice/ifcsheet': patch
---

The DXF writer no longer prints a zero-length polyline segment: a polyline shorter than the printed precision is left out, and a vertex printed the same as the one before it (or a closed polyline's last vertex printed as its first) is dropped. FreeCAD's DXF importer aborted the whole file on such a segment, so every paper DXF failed to open there.
