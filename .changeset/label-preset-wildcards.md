---
"@bimvoice/ifcsheet": minor
---

Label presets take wildcards and a model condition (#1076). In a condition's value, `*` stands for any run of characters and `?` for one, so `Type = GE*` labels every element whose type name starts with GE, whatever its class. It works on the class, type, material, classification and property values too. A value without a wildcard still matches exactly. A new `model` condition matches the name of the model an element comes from (`ARK` or `ARK.ifc`) for federated models; `LabelElement` gains an optional `modelName()`.
