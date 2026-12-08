---
title: Dimensions and text
description: Measure a length with the Dimension tool and write a note on a drawing with the Text tool.
keywords: dimension, measure, length, distance, chain, text, note, write, label, annotation, cota, dimensiune
---

# Dimensions and text

You put a measured length and a line of text on a drawing.

To draw in a view, you must open the view first. Open a sheet, then double-click the view. The tool buttons are on the left. The path at the top reads, for example, "All sheets / A-101 Floor plans 1 / Parter". Select **Back to sheet** to leave the drawing.

## Add a dimension

A **dimension** is a measured line with its length. IfcSheet reads the length from the model. You do not type it.

1. Double-click a view on a sheet.
2. Select **Dimension** on the left. A card opens with the title "Measured, not typed".

   ![The Dimension card: Chain dimensions is ticked](/img/dimension-card.webp)

3. Click the first point. The line at the bottom says "Specify first extension line origin:".
4. Click the second point.
5. Click where the dimension line should go.
6. To add more dimensions in a chain, keep clicking. To stop, select **Done**. `Esc` also works.

**Chain dimensions** is ticked at first. Each new click then adds a dimension from the last point, in one string. Untick it to make each dimension stand alone.

![A plan with a dimension of 8.06 on its left side](/img/dimension-result.webp)

To dimension the whole plan at once, select **Dimension the whole plan** under the **Dimension** button. To do it for every plan, use [Annotate the set](/guide/annotate-the-set/).

## Add text

1. Select **Text** in the **DRAW** list on the left.

   ![The Text card: Click where the text goes and type it](/img/text-card.webp)

2. Click where the text goes.
3. Type the text.

   ![Typing the text Entrance hall on the drawing](/img/text-typing.webp)

4. Press `Enter`. Then press `Esc` or select **Done** to end the tool.

   ![The text Entrance hall on the plan](/img/text-result.webp)

## What you see

The dimension shows its length, for example 8.06. The text shows as you typed it. Both are saved with the project.

## If something is wrong

- **The tools are not on the screen.** You are on the sheet, not in a view. Double-click a view.
- **The dimension has the wrong length.** The length comes from the model. Click the points again, closer to the corners of the wall. Select **Undo** first.
- **You cannot leave the drawing.** `Esc` ends a tool but never leaves the drawing. Select **Back to sheet**.
- **You want to change a dimension later.** Click it to choose it. Press `Delete` to remove it and draw it again.
