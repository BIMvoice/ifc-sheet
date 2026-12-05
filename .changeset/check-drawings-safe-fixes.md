---
"@bimvoice/ifcsheet": minor
"@ifc-lite/mcp": minor
---

The drawing check can fix what is safe to fix, in one step (#994). A dimension figure further than 15 mm from its line goes back to its own place on the line, and a plain text printed over another text moves to the nearest free place on the paper; those faults now say `safeFix: true` and carry the `fix`. `ifcsheet check-drawings --project f --fix` applies them to the project's drafts and saves the file, and the MCP tool `ifcsheet_fix_drawings` does the same on the session's set (one undo step, `dry_run` available). The sheets are drawn and checked again after the fix, and a fix that leaves a fault the first check did not have is taken back. The engine gains `fixDrawings`, `applySafeFixes`, `newFaults` and `describeFixChange`, and the texts of a plain text draft carry `ref.paper`.
