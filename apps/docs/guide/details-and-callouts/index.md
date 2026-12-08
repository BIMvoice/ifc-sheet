---
title: Details and callouts
description: Mark an area on a plan with a detail mark, draw it at a larger scale on its own sheet, and reuse details from the detail library.
keywords: detail, callout, detail mark, detail tool, drafting view, detail library, enlarged, zoom area, A-501, detail level, coarse, fine, crop, section detail
---

# Details and callouts

You mark an area on a plan, and IfcSheet draws that area at a larger scale on its own sheet.

A **detail** is a close-up of a small part of a drawing, for example a door and the wall round it. A **callout** (also called a detail mark) is the dashed frame on the plan that shows which area the detail comes from. It has a label such as "1/A-501". The 1 is the number of the detail. A-501 is the sheet it is on.

## Mark a detail

1. Double-click a plan on a sheet.
2. Select **Add a drawing** on the left. A window opens with the kinds of drawing.
3. Select **Detail of an area**. The line says "Mark the area on the drawing".
4. Click one corner of the area, then the opposite corner.

![A plan with a dashed detail mark labelled 1/A-501](/img/detail-mark.webp)

IfcSheet adds a dashed frame with the label **1/A-501** to the plan. It also makes a new view of that area, and puts it on a new sheet.

## Open the detail sheet

Details go on their own sheets in the A-5xx series. In the demo project the first detail sheet is **A-501**, named "Detail 1 - Parter".

1. Select **Project** in the top bar.
2. Find **A-501 Detail 1 - Parter** in the **SHEETS** list and select it.

   ![The Project panel with the sheet A-501 Detail 1 - Parter](/img/detail-sheets-list.webp)

The sheet shows the area at a larger scale. In the demo project it is 1:25.

![Sheet A-501 with the enlarged detail and its title block](/img/detail-sheet.webp)

## Dimensions and tags in a detail

You can double-click the detail view and add dimensions, text and tags as on any view. See [Dimensions and text](/guide/dimensions-and-text/).

[Annotate the set](/guide/annotate-the-set/) keeps to the frame of a detail. It tags only what lies inside the area you marked. The same holds for the [command line](/reference/command-line/) and [MCP](/reference/mcp/): a detail plan is tagged inside its frame only.

## Detail level

The **detail level** says how much of a wall you see. It can be **Coarse (outlines only)**, **Medium** or **Fine (every layer)**. At first it follows the scale: 1:100 and smaller scales are coarse, 1:50 and larger are fine.

To set it for one view, open the view's **Visibility / Graphics** and choose **Detail level**. The choices are **By scale**, **Coarse (outlines only)**, **Medium** and **Fine (every layer)**.

To set it for many views, open a view template and choose **Detail level** under "What shows in". The choices are **Follow the scale** and the three levels. A view that has its own level keeps it. A view without one reads **From the template**.

## Drafting views and the detail library

A **drafting view** is a view without a model. You draw it by hand, for example a roof edge or a stair. Select **Add a drawing**, then **Drafting view**, then **Blank drafting view**. Placing a drafting view on a new sheet puts it in the A-5xx details series too.

The **detail library** keeps drawn details so you can use them in any project.

1. Open the **Project** panel.
2. Select a drafting view and choose **Save to the detail library**.
3. In another project, use **Add a drawing**, **Drafting view**, and choose the detail from the library.

You can carry the library from one computer to another as a library file. Use **Export library** and **Import library** in the **Project** panel. A saved detail carries its lines, layers, hatch patterns and symbols.

## What you see

A dashed frame and a label on the plan. A new sheet with the enlarged area, at a scale such as 1:25.

## If something is wrong

- **The detail has no walls or the walls look too simple.** The detail level is coarse. Set **Detail level** to **Fine (every layer)** for the view.
- **The label on the plan does not match the sheet.** The label follows the sheet number. If you renumber the sheet, the label follows.
- **A message says "The detail library is empty."** Save a drafting view to it first, or import a library file.
- **A message says "The detail library already has" a name.** Rename your drafting view, or remove the old entry.
