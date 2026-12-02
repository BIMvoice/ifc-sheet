# Install IfcSheet and use it offline

IfcSheet can be kept on your computer, so it opens and works without internet.

## Turn it on

1. Open [ifcsheet.bimvoice.com](https://ifcsheet.bimvoice.com) while you are online.
2. Choose **?**, then **Use offline…**. The window says how much room it takes (about 90 MB on the computer, 22 MB to download) and where it stands.
3. Choose **Use offline** and wait for *Ready*.

To have it as an app with its own window and icon, choose **Install** in the browser's address bar or menu (Chrome, Edge), or **File, Add to Dock** (Safari). The installed app turns offline use on by itself the first time it opens online, unless the browser is set to save data.

## What works without internet

Opening IFC files from your disk, the drawing set, sheets, annotations, schedules, PDF and DXF, saving and opening projects, and the demo project. Maps, cloud files, live collaboration, the assistant, the MCP pages and compiling TypeScript scripts need internet.

Your files are never part of what is kept: the list of kept files is fixed when IfcSheet is built, and nothing is added to it while you work.

## Updates

Online, opening IfcSheet always gets the newest version, and the kept copy follows. A tab that was open when a new version came out keeps working with the version it started with and says *A new version of IfcSheet is ready*; choose **Reload** there or in **? > Use offline…** when it suits you. IfcSheet does not reload by itself while you use it offline.

## Turn it off

**? > Use offline… > Stop using offline** removes the kept copy. Clearing the site's data in the browser also does, together with the projects autosaved there.

## For maintainers

The build writes `sw.js` (`apps/viewer/vite-plugins/offline-worker.ts`, sources in `apps/viewer/src/offline/`). Which files are kept is decided in `precache-list.ts`; which requests are answered in `request-rules.ts`. API, MCP, sign-in and analytics requests are never answered, and nothing is stored while the app runs.

**Kill switch.** Set `OFFLINE_ENABLED` to `false` in `apps/viewer/src/offline/config.ts` and deploy once. `sw.js` then deletes every kept copy and unregisters itself, and the page does the same for a browser that has not fetched that file yet. A browser picks it up the next time it is online and IfcSheet is opened or its tab looks for an update; no tab is reloaded. Never delete `sw.js` from the deploy instead: a browser that gets a 404 for it keeps the worker it has.

**Check.** `node tests/e2e/offline-993.manual.mjs <dist A> <dist B>` runs the whole story on two production builds (how to make them is in its header).
