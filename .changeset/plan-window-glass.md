---
"@bimvoice/ifcsheet": patch
---

A plan's window reads as a window at 1:100: at a coarse or medium detail level it keeps one glass line along the middle of its frame (`OpeningSymbol.glass`, `windowGlass`), and no hidden line is drawn through its frame (`withoutHiddenInWindows`, `windowFrames`, `closedOutlines`): the edge of the floor slab below and the joints of the wall under the sill are left out there, as the app's drafting view and sheets and the engine's PDF and DXF all draw it.
