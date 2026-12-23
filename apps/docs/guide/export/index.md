---
title: "Export: PDF, DXF and handover"
description: Issue the drawing set as one PDF, as zipped SVG or DXF, or as a handover ZIP with the IFC and the schedules.
keywords: export, issue, pdf, print, dxf, svg, zip, handover, drawing list, csv, xlsx, save as pdf, file name, imprimare, issue name, date
---

# Export: PDF, DXF and handover

You issue the whole drawing set as a PDF, or as DXF files, or as a handover package.

To **issue** a set means to send out a numbered version of it. IfcSheet writes the date and the issue name on the title blocks and on the drawing list.

## Issue the set as PDF

1. Open the drawing set.
2. Select **Issue the set**. A panel opens.

   ![The Issue the set panel with the Issue as PDF button](/img/issue-panel.webp)

3. Type an **Issue name** (optional).
4. Check the **Issue date**. It is printed in the title block of every sheet. If you leave it empty, it is today.
5. Tick **Drawing list as first page** if you want a list of all sheets on page 1.
6. Select **Issue as PDF**.

Your browser saves one PDF. Each sheet is one page.

In the PDF, click a row of the drawing list, or the sheet reference on a section, elevation or detail mark (for example `1 / A-301`), to go to that sheet. A sheet that is not in the issue has no link.

## Print one sheet

Open a sheet. Select **PDF** or **DXF** in the top bar to save that sheet. You can also press `Ctrl+P` (`⌘P` on a Mac) to print.

## Other formats

| Button | What you get |
| --- | --- |
| **Issue as PDF** | One PDF for the whole set |
| **SVG, zipped** | One SVG file for each sheet, in a ZIP |
| **DXF, zipped** | One DXF file for each sheet, in a ZIP. You can open these in CAD programs. |
| **Hand over (ZIP)** | The handover package, see below |

## The handover package

Select **Hand over (ZIP)**. IfcSheet issues the set and packs these files in one ZIP:

- The IFC, as it was loaded.
- Every schedule, as an XLSX file.
- The drawing list, as an XLSX file.
- The drawings, as DXF files.

DWG export is not available yet.

When it is done, a message says "Handover package: 24 files in" and the file name. The number depends on your set.

### File names

Use **File name pattern** to name the files. The default is `{number} {sheet}`. You can use these tokens: `{project}`, `{number}`, `{sheet}`, `{revision}`, `{date}` and `{issue}`. Names are plain ASCII, without slashes, at most 100 characters. Two files with one name get "(2)". The panel shows an example, for example "A-101 Ground floor.dxf". Select **Default** to go back to the standard pattern.

## Other options

- **Show only the clouds of each sheet's current revision**: leaves out old [revision clouds](/guide/revision-clouds/).
- **Archival metadata**: a box you can tick for archive information. Leave it empty if you do not need it.
- The **Issue the set** panel also has **Books**. A book is a named choice of sheets for one person, in an order of its own.

## What you see

A PDF, a ZIP or both in your downloads folder. The title blocks show the issue date.

## If something is wrong

- **The PDF is missing a sheet.** The sheet may not be in the book you chose. Check the book in the **Issue the set** panel.
- **The PDF has no dimensions or tags.** You did not annotate the set. See [Annotate the set](/guide/annotate-the-set/). A PDF made with the [command line](/reference/command-line/) has no dimensions or tags.
- **You need DWG.** DWG export is not available yet. Use the DXF.
