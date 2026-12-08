---
"@ifc-lite/mcp": patch
---

ifcsheet_set_title_block accepts the ISO 7200:2004 title block fields, and a title block value longer than ISO 7200 recommends is a warning in ifcsheet_check_readiness, not a reason the model is not ready.
