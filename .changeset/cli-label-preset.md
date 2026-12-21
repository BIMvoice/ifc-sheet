---
"@bimvoice/ifcsheet": minor
---

`ifcsheet build --project p.ifcsheet --label-preset <name>` runs a label preset of the project on every plan of the set, as LABELALL does in the app (#1076). The labels go on the sheets the PDF and the DXFs print, and the CLI says how many it placed. It runs alone, or beside `--annotate`, after TAGALL's tags. A preset the project does not have is a usage error that names the ones it has. A label type the preset names and the project lacks is reported, and its groups label nothing. New `runLabelPreset` places a preset's labels on one view. The app's LABELALL now calls it, so the app and the CLI place labels the same way.
