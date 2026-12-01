---
"@bimvoice/ifcsheet": minor
---

Coverings are a category of their own in a view's graphics (#960). `IfcCovering` leaves `other` for a new `coverings` category, listed before it in `VIEW_CATEGORY_CLASSES`, so a plan, section or elevation (and a view template) can hide or restyle coverings without the proxies, plates, footings and piles. A saved view, template or library from before keeps its drawing: where it hides or restyles `other` and has no `coverings` entry, the reader gives the coverings the same setting (`readGraphics`, used by the project, `.bvlib` and `.bvset`, the CLI and the MCP server). A table written now always carries a `coverings` key beside `other` (`withCoveringsMark`), so hiding only `other` does not hide the coverings after save and reopen.
