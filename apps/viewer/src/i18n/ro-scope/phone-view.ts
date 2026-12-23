/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * What `locales/ro.test.ts` requires Romanian for on a phone: the buttons and menus around the 3D view, the start card, opening a
 * model and the Section tool. The Measure tool shares its prefix with the Measurements panel, so its bar and hints are named apart.
 */
export const prefixes: readonly string[] = [
  'shellChrome.layout.', 'shellChrome.mobileToolbar.', 'viewportLighting.container.', 'viewportLighting.overlays.', 'visibilityChips.', 'visibilityEmpty.',
  'geometryModeBanner.', 'mergeLayersBanner.', 'landXml.unitsPrompt.', 'loadPhase.', 'viewCube.', 'panelNoModel.', 'entityContextMenu.', 'tours.tourInvite.',
  'webgpuTroubleshooting.', 'sectionTool.', 'alignmentSection.', 'measure.hint.', 'measure.mode.', 'measure.angleKind.', 'measure.bar.', 'measure.chip.',
];
export const keys: readonly string[] = ['shellChrome.statusBar.hiddenCount', 'shellChrome.statusBar.ghostedCount', 'measure.snap.label', 'measure.geo.label', 'measure.section.list.label', 'measure.clearAll', 'measure.close', 'measure.cancelEsc'];
