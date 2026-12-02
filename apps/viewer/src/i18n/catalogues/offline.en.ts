/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import type { TranslationValue } from '../types';

/** Offline use: the Help menu's dialog, the new-version notice and what a part says that needs internet (#993). */
export const offlineEn = {
  'offline.menu': 'Use offline…',
  'offline.title': 'Use IfcSheet offline',
  'offline.what': 'IfcSheet is kept on this computer and opens without internet: open an IFC from your disk, draw, annotate, print to PDF and DXF, save and open projects. Your files are never part of it: they stay where they are.',
  'offline.needs': 'Maps, cloud files, live collaboration, the assistant and compiling TypeScript scripts still need internet.',
  'offline.install': 'To have it as an app with its own window, choose Install in the browser’s address bar or menu (in Safari: File, Add to Dock). The installed app turns offline use on by itself.',
  'offline.cost': 'Takes about {size} MB on this computer, {download} MB to download. Each new version is downloaded when you are online.',
  'offline.state.off': 'Offline use is off in this browser.',
  'offline.state.saving': 'Keeping IfcSheet on this computer…',
  'offline.state.progress': 'Keeping IfcSheet on this computer: {percent} %',
  'offline.state.ready': 'Ready: IfcSheet opens without internet in this browser.',
  'offline.state.failed': 'IfcSheet could not be kept on this computer. Check the connection and the free space, then try again.',
  'offline.state.unavailable': 'This browser or this copy of IfcSheet does not offer offline use. A private window may not either.',
  'offline.enable': 'Use offline',
  'offline.disable': 'Stop using offline',
  'offline.retry': 'Try again',
  'offline.close': 'Close',
  'offline.update': 'A new version of IfcSheet is ready.',
  'offline.reload': 'Reload',
  'offline.partNeedsInternet': 'This part of IfcSheet needs internet.',
} as const satisfies Record<string, TranslationValue>;
