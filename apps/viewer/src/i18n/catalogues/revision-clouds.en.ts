/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import type { TranslationValue } from '../types';

export const revisionCloudsEn = {
  'revclouds.cmd': 'CLOUDS',
  'revclouds.title': 'Revision clouds',
  'revclouds.where.all': 'all drawings',
  'revclouds.where.here': 'this drawing',
  'revclouds.where.sheet': 'this sheet',
  'revclouds.hideSheet': 'Hide the clouds of this sheet',
  'revclouds.showSheet': 'Show the clouds of this sheet',
  'revclouds.hideAll': 'Hide the clouds of all drawings',
  'revclouds.showAll': 'Show the clouds of all drawings',
  'revclouds.hiddenNote': 'Hidden clouds are not drawn, picked or printed, and stay in the project. The clouds drawn by hand on the same drawings are hidden with them.',
  'revclouds.byHand': 'Also delete the clouds drawn by hand',
  'revclouds.deleteSheet': 'Delete the clouds of this sheet',
  'revclouds.deleteAll': 'Delete the clouds of all drawings',
  'revclouds.sure': { one: 'Delete {count} cloud from all drawings, with the one drawn by hand? Undo brings it back.', other: 'Delete {count} clouds from all drawings, with those drawn by hand? Undo brings them back.' },
  'revclouds.sure.yes': 'Delete them',
  'revclouds.sure.no': 'Keep them',
  'revclouds.deleted': { one: '{count} cloud deleted.', other: '{count} clouds deleted.' },
  'revclouds.none': 'There are no clouds to delete.',
  'revclouds.msg.line': '{text}',
  'revclouds.msg.hidden': 'Revision clouds hidden in {where}.',
  'revclouds.msg.shown': 'Revision clouds shown in {where}.',
  'revclouds.msg.deleted': { one: '{count} revision cloud deleted from {where}.', other: '{count} revision clouds deleted from {where}.' },
  'revclouds.msg.none': 'There are no revision clouds to delete in {where}.',
  'revclouds.msg.confirm': { one: 'This deletes {count} revision cloud from all drawings, with the one drawn by hand. Type CLOUDS DELETE ALL HAND CONFIRM to do it; Undo brings it back.', other: 'This deletes {count} revision clouds from all drawings, with those drawn by hand. Type CLOUDS DELETE ALL HAND CONFIRM to do it; Undo brings them back.' },
  'revclouds.msg.usage': 'CLOUDS takes HIDE, SHOW or DELETE, then ALL for every drawing (without it, the drawing or sheet in front), and for DELETE also HAND for the clouds drawn by hand. Not "{arg}".',
} as const satisfies Record<string, TranslationValue>;
