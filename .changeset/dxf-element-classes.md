---
"@bimvoice/ifcsheet": patch
---

`--dxf-layers element` gives every element class of the milestone models a layer: footings on S-FNDN, lifts on A-FLOR-EVTR, curtain wall panels (IfcPlate) on A-GLAZ-CURT, the site on C-TOPO, the StandardCase classes with their base class, and the classes that do not say their discipline (proxies, parts, assemblies, civil elements, generic distribution elements) on the generic X-ELEM. Nothing of a classed element is left on CUT, SEEN or HIDDEN.
