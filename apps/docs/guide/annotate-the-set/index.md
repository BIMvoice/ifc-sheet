---
title: Annotate the set
description: Add tags, dimensions and level marks to every view of the drawing set in one step.
keywords: annotate, tag, tagall, dimall, levelall, dimension, level mark, door tag, window tag, room name, area, whole set, automatic, what is missing, check the set
---

# Annotate the set

You add door tags, window tags, room names, dimensions and level marks to every view in one step.

A **tag** is a small label on a door, window or room. A **level mark** is a symbol with a height, such as +2.70. A **dimension** is a measured line with a length.

## Steps

1. Open the drawing set.
2. Select **Annotate the set**. A panel opens.

   ![The Annotate the set panel](/img/annotate-panel.webp)

3. Tick what you want:
   - **Tag every plan, and the rooms of every section and elevation (TAGALL)**. You can choose **Doors**, **Windows** and **Rooms** separately.
   - **Dimension every plan (DIMALL)**.
   - **Level marks on every elevation and section (LEVELALL)**.
4. Under **Annotate**, choose where to work: **This drawing**, **This sheet**, **Chosen drawings** or **The whole set**. A line tells you how many drawings it will annotate, for example "Will annotate 11 drawings."
5. Select **Annotate the set**.

IfcSheet shows its progress: "Annotating view 3 of 11". At the end it says, for example, "Added 150 on 9 of 11 views." The numbers depend on your model.

## What you see

Each view now has tags, dimensions or level marks. Each view in the result list has a status:

- **Added**: IfcSheet put new items on the view.
- **Already annotated**: the view already had them. IfcSheet does not add them a second time.
- **Skipped**: IfcSheet had nothing to add, or it could not draw the view. A reason is shown.

One **Undo** takes the whole run back.

## Find out what is missing

Select **What is missing**. The panel lists the gaps, for example "Parter on A-101: 14 doors without a tag." Select **Check the set** to check again. A **Fix** button next to a line runs the right command for that line, for example **Fix TAGALL** or **Fix DIMALL**.

![The What is missing panel with Fix buttons](/img/missing-panel.webp)

## Save your choices as a preset

Type a name under **Presets** and select **Save as preset**. The preset keeps your ticked commands. You can then run it again with one click.

**Label presets** are for labels on the elements that meet every condition of a group, for example an IFC class. You run one with the command `LABELALL`.

## If something is wrong

- **A message says "Choose at least one command."** Tick at least one box.
- **A message says "The set has no view these commands run on."** The set has no plan, elevation or section. Add a drawing first. See [Sheets and views](/guide/sheets-and-views/).
- **A view says "Skipped".** Read the reason. "Nothing to annotate on this view." is normal for a view without doors or rooms.
- **You do not like the result.** Select **Undo**. One step takes back the whole run.
