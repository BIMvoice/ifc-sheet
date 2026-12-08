---
title: Revision clouds
description: Mark what changed in a new revision with a revision cloud, and hide, show or delete clouds.
keywords: revision cloud, cloud, revision, change, mark, revisions, rev, hide clouds, delete clouds, clouds command, revizie
---

# Revision clouds

You circle a change on a drawing with a cloud line, and link it to a revision.

A **revision** is a numbered version of the set, such as "A" or "B". A **revision cloud** is a cloud-shaped line round the part of the drawing that changed in that revision.

## Add a revision

A cloud belongs to a revision. Add the revision first.

1. Open a sheet.
2. Select **Revisions**. A card opens.
3. Select **Add a revision**.
4. Fill in the **Revision code**, the **Date**, the **Description** and **By**.
5. Select **Done**.

![The Revisions card with Add a revision](/img/revisions-card.webp)

## Draw a cloud

1. Double-click a view on the sheet.
2. Select **Revision cloud** in the **DRAW** list. A card opens.

   ![The Revision cloud card: Click two opposite corners](/img/cloud-card.webp)

3. Under **The cloud belongs to**, choose the revision.
4. Click two opposite corners of the area. A cloud is drawn round them.
5. Select **Done**.

## Hide, show or delete clouds

Open the **Revisions** card. The part **REVISION CLOUDS** has these buttons:

- **Hide the clouds of this sheet** and **Hide the clouds of all drawings**. A hidden cloud is not drawn, picked or printed. It stays in the project. The button then reads **Show the clouds of this sheet**.
- **Delete the clouds of this sheet** and **Delete the clouds of all drawings**. Tick **Also delete the clouds drawn by hand** to delete those too. IfcSheet asks first: "Delete 3 clouds from all drawings?" Select **Delete them** or **Keep them**. **Undo** brings them back.

You can also type a command. `CLOUDS HIDE`, `CLOUDS SHOW` and `CLOUDS DELETE` work on this drawing or sheet. Add `ALL` to work on every drawing.

## Show only the current revision

When you issue the set, tick **Show only the clouds of each sheet's current revision**. Old clouds are then left out of the PDF. See [Export](/guide/export/).

## What you see

A cloud line round the changed area. The title block reads the latest revision of the sheet. The sheet lists the revisions its clouds belong to.

## If something is wrong

- **A message says "There is no revision yet."** Add one with **Revisions** first. A cloud belongs to a revision.
- **The clouds are gone from the PDF.** You hid them, or you ticked **Show only the clouds of each sheet's current revision**.
- **You deleted clouds by mistake.** Select **Undo**.
