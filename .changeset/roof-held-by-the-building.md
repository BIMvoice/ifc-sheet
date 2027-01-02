---
"@bimvoice/ifcsheet": patch
"@ifc-lite/viewer": patch
---

A roof that a model contains in its building or site instead of a storey is part of the house, even though its eaves reach past the walls. The command line and the MCP server drew such a house without its roof, with the height of its walls as the top level. In the app, which did draw the roof, the sheets were laid out without it, so an elevation could run over the sheet's frame. The roof of a shed or a carport beside the house stays out, as before.
