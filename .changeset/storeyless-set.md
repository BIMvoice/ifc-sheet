---
"@bimvoice/ifcsheet": minor
"@ifc-lite/mcp": patch
---

A model with no storey, or whose storeys hold nothing drawn, gets the drawing set the app gives it: `ifcsheet build` and the MCP server refused it as having "no geometry", though it had some. The set is measured on the model's main body (`mainBodyFrame`, the rule the app now shares), so an element far away does not stretch the sheets, and a model with no storey has one plan cut at mid-height. In the app such a set is now framed on walls with openings too, where it could be cut short, and the plan of a model under 2 m high is cut inside it, where it could be blank. The command line and `ifcsheet_generate_set` say so, and name the elements left out of the frame. A model with nothing to draw is still refused, and the message says whether it has storeys but no geometry, no geometry at all, or only a site, terrain, rooms or openings.
