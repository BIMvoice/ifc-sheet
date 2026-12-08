---
title: Hatches
description: Fill a wall or an area of a drawing with a hatch pattern, and change the pattern, scale and angle.
keywords: hatch, hatching, fill, pattern, pat file, material, cut, wall, hasura, zone, area
---

# Hatches

You fill a cut wall or a closed area with a pattern of lines.

A **hatch** is a pattern of lines that fills an area on a drawing. A **cut element** is a wall, slab or column that the plan or section cuts through.

## Steps

1. Double-click a view on a sheet.
2. Select **Hatched zone** in the **DRAW** list. A card opens.

   ![The Hatched zone card with the choices This area, All joined and Same material](/img/hatch-card.webp)

3. Under **A click fills**, choose what a click fills:
   - **This area**: a closed area, such as the inside of a closed polyline.
   - **All joined**: the cut element you click and every cut element joined to it.
   - **Same material**: every cut face of the same material on this drawing.
4. Choose the **Pattern**. Set the **Scale** and the **Angle**.
5. Click inside the area or on the cut element.
6. Select **Done** when you have finished.

![A wall hatched with the pattern LINES45](/img/hatch-result.webp)

## Use your own pattern

Select **Add a hatch pattern** and choose a `.pat` file. Its patterns join the list. The first one is picked at once. The project saves them.

## Change a hatch

Click a hatch to choose it. The card shows **Change**. Choose how far the change goes: **This hatch**, **All joined**, **Same material** or **Same pattern**. Then change the pattern, scale or angle. The numbers tell you how many hatches change.

## Hatch by material

You can also hatch cut elements by their material on every drawing, with nothing to click. Select **Materials** in the card.

## What you see

The area is filled with the pattern. A hatch made from cut elements follows them when you [reload the IFC model](/guide/reload-the-model/).

## If something is wrong

- **A message says "No cut element there."** Click inside a cut wall, slab or column. Or choose **This area** to fill a closed area.
- **A message says "The element there has no material."** Choose **All joined** or **This area**.
- **The pattern is too fine or too coarse.** Change **Scale**. A larger number spreads the lines.
