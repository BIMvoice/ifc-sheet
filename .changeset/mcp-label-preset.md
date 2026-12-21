---
'@ifc-lite/mcp': minor
'@bimvoice/ifcsheet': minor
---

`ifcsheet_annotate` takes `label_preset`: a label preset of the loaded project runs on every plan, as the app's LABELALL with a preset and `ifcsheet build --label-preset` do. Alone it places only its labels; with `commands` or `preset` it runs beside them. The reply carries `label_preset {name, labels_placed, label_types_missing}`; a preset the project lacks is refused with the presets it has. `@bimvoice/ifcsheet` exports `labelPresetOfProject`, `annotateWithLabelPreset`, `presetLabelsAdded` and the `LabelPresetChoice` type for it.
