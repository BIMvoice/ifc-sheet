---
"@bimvoice/ifcsheet": minor
"@ifc-lite/viewer": patch
---

A DXF names one text style per face its text is set in, each with its TrueType file and family: Inter for the sheet's text, and Arial, Times New Roman or Courier New (upright or italic) for a project's Tables style, as the PDF prints them. Every TEXT points at its face's style and each dimension style sets its figure in Inter, so a CAD program shows the sheet's fonts instead of the SHX `txt`, and a user restyles one face at once. The `Tables` text style and the `TablesFace` type are replaced by these styles and `DxfTextFace`.
