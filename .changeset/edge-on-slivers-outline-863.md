---
"@ifc-lite/wasm": patch
---

`meshOutline2d` leaves out a triangle thinner than 0.01 mm in the view, as edge-on to it. A face seen edge-on, fan-triangulated from one corner, came out of f32 rounding as hundreds of slivers a few micrometres thick crossing each other, and the outline of one window seen from the side took over two minutes, so an elevation on that side never finished and its drawing worker was taken for dead (#863). The same elevation now draws in about 13 s, the slowest window outline in about 1 s, and on that model no outline changed by a ring or by its area.
