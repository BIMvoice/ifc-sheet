---
title: Reload the IFC model
description: Bring in a new version of the IFC model and keep your sheets, views and annotations.
keywords: reload, update model, new version, new ifc, changed model, revision of the model, reloadmodel, what changed, keep annotations, refresh
---

# Reload the IFC model

You bring in a new version of the IFC model, and your sheets, views and annotations stay.

Use this when the architect or engineer saves the model again from the design program. You do not start the project again.

## Steps

1. Save the new IFC file under the old name, or keep it ready.
2. Select **Project** in the top bar.
3. Select **Reload the IFC model**. The text under it says "Bring in the model as it was saved again in its authoring tool."
4. Pick the new file if IfcSheet asks for it.

   ![The Project panel with the Reload the IFC model button](/img/project-drawer.webp)

5. Wait. The line says "Reloading the model…".

You can also type the command `RELOADMODEL`.

## What you see

A message such as "Bloc P+4.ifc reloaded. The project is kept; 12 elements changed." Drawings are drawn again on the new model.

Select **What changed** to see the list of changes.

### New elements

If the new version has new rooms, doors or windows, you see an offer: "New in this version: 2 rooms, 3 doors. Tag them on the drawings that already tag that kind?" Select **Tag them**. One undo takes the tags back.

### Text you typed over the model

You may have typed a tag text over a value from the model. If the model now says something else, IfcSheet marks it: "Typed text differs from the model". A list called **Typed over the model** shows each one. For each, choose **Keep typed** or **Use model value**. **Use model value for all** changes all of them at once.

### Annotations that lost their element

If an element is gone from the new model, its annotation stays. The message says "1 annotation lost its element. It is kept, and What changed lists it." Open **What changed**, then move or delete the annotation.

## If something is wrong

- **A message says "A model is still loading."** Wait until it has finished, then reload.
- **A message says "No model is loaded to reload."** Open a model first.
- **A message says "Several models are loaded."** Reload works on a project drawn from one model only.
- **A message says "The model could not be reloaded".** The message gives the reason. Check that the file is a valid IFC file.
- **A message says "what changed in it could not be found".** The new model is in, but IfcSheet could not compare it with the old one. Your annotations are still there. Check the drawings by eye.
