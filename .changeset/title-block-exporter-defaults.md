---
"@bimvoice/ifcsheet": patch
---

The title block no longer prints the values Revit writes into an untouched project: "Project Number" or "Project Name" as the project, "Project Status" as the phase, "Organization Name" as the organisation, and "Enter address here" or "<Default>" in the address. They count as not in the model, so the field falls back to the next source or stays empty and is listed as missing; a partly default address keeps its real lines. The set is no longer named "Project Number" either. A value typed by the person is never filtered, and the IFC itself is not changed.
