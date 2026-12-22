---
title: Sheets and views
description: How IfcSheet builds sheets from views, and how to open a sheet, change its scale and fill in its title block.
keywords: sheet, view, plan, elevation, section, scale, title block, cartus, paper, page, 1:100, add a drawing, place, viewport
---

# Sheets and views

You open a sheet, change its scale, add a view to it and fill in its title block.

## How the set is built

A **view** is one drawing of the model, for example the plan of one floor. A **sheet** is one page of the set. A sheet holds one or more views. IfcSheet makes the sheets and views for you when you open a model. You can then change them.

Each sheet has a number and a name, for example "A-101 Floor plans 1". Plans are on A-1xx sheets, elevations on A-2xx and sections on A-3xx. Details are on A-5xx. See [Details and callouts](/guide/details-and-callouts/).

When the model has footings or piles, the set also has a foundation plan. It is on the lowest level and has a sheet of its own, after the other A-1xx sheets. It draws the footings, piles, base slabs and foundation walls, and nothing else.

![The sheets of the demo project, A-101 to A-301](/img/wall.webp)

## Open a sheet

1. Open the drawing set. See [Open a model](/getting-started/open-a-model/).
2. Double-click a sheet. The sheet fills the screen.
3. Use the mouse wheel to zoom. Drag the paper to move it.
4. Select **All sheets** at the top left to go back to the overview.

![Sheet A-101: two floor plans, a title block and the buttons for scale, paper and export](/img/sheet.webp)

You can also open a sheet from the **Project** panel. Select **Project** in the top bar and select a sheet in the **SHEETS** list.

![The Project panel with the list of sheets](/img/project-drawer.webp)

## Change the scale

The top bar of a sheet has three scale buttons: **1 : 50**, **1 : 100** and **1 : 200**. Select one. The views on the sheet are drawn again at that scale. The title block shows the new scale.

IfcSheet picks the largest scale that fits the paper. The first choice is also shown as a reason, for example "1 : 100, the largest that fits".

## Add a view to a sheet

1. Open the sheet.
2. Look at the panel **Place on this sheet**. It lists the views that are not on the sheet.
3. Drag a view onto the sheet. Or select one, and it goes to the middle.

To make a new view, select **Add a drawing**. You can choose from these kinds:

- Plan of a storey, section or elevation.
- Structural plan, foundation plan or roof plan.
- Reflected ceiling plan or interior elevations of a room.
- Detail of an area or drafting view.

![The Add a drawing window with the kinds of drawing](/img/add-drawing.webp)

## Move or remove a view

- Click a view to choose it.
- Drag it to move it.
- Press `Delete` to take it off the sheet.
- Double-click it to draw in it. See [Dimensions and text](/guide/dimensions-and-text/).

## Fill in the title block

1. Open the sheet.
2. Select **Title block**. A panel opens with the fields: Project, Address, Client, Organisation, Phase, Project no., Project manager, Designed by, Drawn by and more.
3. Type a value in a field. It applies to this sheet only. A field you leave alone follows the project.

A label next to the field tells you where the value comes from. For example, Project says "from IfcProject.Name". "not in the model" means the IFC has no value, so you type one.

![The Title block panel with the fields of sheet A-101](/img/title-block.webp)

## What you see

The title block in the corner of the sheet shows your values. The date is today's date until you set an issue date. See [Export](/guide/export/).

## If something is wrong

- **A title block field is empty.** The model does not have that value. Type it in the **Title block** panel. The panel "What is missing" lists such fields, for example "Sheet A-101 has no Drawn by in its title block".
- **A view is too big for the sheet.** Choose a smaller scale, for example **1 : 200**. Or use **Paper** to change the paper size.
- **The sheet has no views.** Use the panel **Place on this sheet** to add one.
