---
"@bimvoice/ifcsheet": minor
---

A DXF by element (`--dxf-layers element`, the app's element layers) no longer puts every IfcBuildingElementProxy on one `X-ELEM` layer. An element of a class that does not say what the thing is (a proxy, a part, an assembly, a plate that is no curtain panel, a generic flow or distribution element) goes on `X-ELEM-<KEY>`, its hidden lines on `X-ELEM-<KEY>-HIDD`. The key is the Name of its type, else its ObjectType, else its Name without a trailing instance number, folded to ASCII capitals, digits and dashes and at most 24 characters (a longer one ends in four hex digits of a hash, so two long names stay two layers). An element nothing names stays on `X-ELEM`. `@bimvoice/ifcsheet/dxf` exports the rule (`elementLayerKey`, `elementLayerKeyReader`, `splitsByName`, `NAMED_CLASSES`); `CadLayerRule` has `byName` and `nameSuffix`, `CadSubject`, `DxfSubject` and a sheet's pens `nameKey`, and `DxfSheetOptions` `layerKeyOf`.
