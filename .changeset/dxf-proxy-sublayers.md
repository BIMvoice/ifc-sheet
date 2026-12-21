---
"@bimvoice/ifcsheet": minor
"@ifc-lite/viewer": patch
"@ifc-lite/mcp": patch
---

DXF by element: a proxy, and any other element whose class does not say what it is, goes on a sublayer of X-ELEM named for what it is, so the furniture a model holds as proxies can be switched off on its own. The name is the element's type Name, else its ObjectType, else its Name, written in capitals with `_` for anything a layer name may not hold (X-ELEM-CHAIR, hidden lines on X-ELEM-CHAIR-HIDD); an element with none of them stays on X-ELEM. A model gets at most 48 such layers: beyond that the names the most elements share are kept first, the places left go to the other names in order of name, and the rest stay on X-ELEM, so a model of thousands of numbered proxies does not write thousands of layers and one more name never costs more than one layer. A name that would spell the hidden-line layer's own field takes a `_` (a type named "Hidd" is on X-ELEM-HIDD_, not on X-ELEM-HIDD). The app's DXF, `ifcsheet build --dxf --dxf-layers element` and the MCP DXF tool name them alike; in the app a proxy renamed, given an ObjectType or another type in the session is on the layer of its new name. Naming a model's elements no longer calls the parser's on-demand attribute extractor: a Name comes from the entity table, and an ObjectType is read from the element's record once a model, only for an element whose type gives no name.

What has no element keeps its pen layer by element too. A symbol with no class is no longer put on the doors' A-DOOR-SYMB, a line drafted on the layer "0" goes on A-ANNO-SYMB instead of DXF layer 0, and the command line's material hatches go on their element's layer as the app's do.
