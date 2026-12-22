---
"@bimvoice/ifcsheet": patch
---

The elevation marks of a crowded ground plan are placed in a fraction of the time, in the same places. The search for a clear place along a side tested every place a mark could slide to against every box on the plan; it now tests only the boxes in the band the mark slides along, the only ones that can stop it. On a large model's 28-sheet set this was about 9 s of drawing the sheets.
