---
"@bimvoice/ifcsheet": minor
"@ifc-lite/viewer": patch
"@ifc-lite/mcp": patch
---

DXF by element: a proxy, and any other element whose class does not say what it is, goes on a sublayer of X-ELEM named for what it is, so the furniture a model holds as proxies can be switched off on its own. The name is the element's type Name, else its ObjectType, else its Name, written in capitals with `_` for anything a layer name may not hold (X-ELEM-CHAIR, hidden lines on X-ELEM-CHAIR-HIDD); an element with none of them stays on X-ELEM. A model gets at most 48 such layers: beyond that the names the most elements share are kept and the rest stay on X-ELEM, so a model of thousands of numbered proxies does not write thousands of layers. The app's DXF, `ifcsheet build --dxf --dxf-layers element` and the MCP DXF tool name them alike.

What has no element keeps its pen layer by element too. A symbol with no class is no longer put on the doors' A-DOOR-SYMB, a line drafted on the layer "0" goes on A-ANNO-SYMB instead of DXF layer 0, and the command line's material hatches go on their element's layer as the app's do.
