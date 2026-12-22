---
"@bimvoice/ifcsheet": minor
"@ifc-lite/viewer": minor
---

The starting set of a model with footings or piles (IfcFooting, IfcPile and their subtypes, among the meshes the set is framed on) has a foundation plan: the foundation starter of "Add a drawing", on the lowest level, first among the plans, so in a new set the plans after it pair one place later. A model with neither starts with the set it had before. A set made by a set template, and a set already laid out (a saved project, DRAFTSET on it, `build --project`), gains none. The discipline plan starters move to the engine (`DISCIPLINES`, `defaultDisciplineLevel`, `disciplineViewFor`, `startingFoundationPlan`, `isFootingOrPile`, `hasFootingsOrPiles`), so the app and `ifcsheet build` make the same view. A discipline plan is now named in the project's language (`names.view.discipline.*`, English and Romanian), also when "Add a drawing" makes it. `OpenedModel` and `SetModel` gain `footingsOrPiles`. A set template no longer counts a discipline plan as a storey (`planStoreys`, `ruleOf`).
