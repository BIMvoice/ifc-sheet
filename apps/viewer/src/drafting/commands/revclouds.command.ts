/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * CLOUDS (#970, #971): hide, show or delete revision clouds without opening a panel.
 *
 *   CLOUDS HIDE [ALL]            hide the clouds of the drawing or sheet in front, or of every drawing
 *   CLOUDS SHOW [ALL]
 *   CLOUDS DELETE [ALL] [HAND]   delete the clouds WHATCHANGED drew; with HAND, those drawn by hand too
 *   CLOUDS DELETE ALL HAND CONFIRM   the one form that asks first: every cloud of every drawing
 *
 * One undo step each. The work is `@/project/revision-clouds`, the same the Revisions card and What changed run.
 */

import { cloudScopeOf, ALL_CLOUDS, cloudsIn, deleteClouds, setCloudsHidden, type CloudScope } from '@/project/revision-clouds';
import { resolve } from '@/i18n/registry';
import type { DraftCommandDef } from './types';

const noCreate: DraftCommandDef['create'] = () => ({ prompt: () => ({ key: 'revclouds.cmd' }), input: () => 'point', basePoint: () => null, onEnter: () => 'done' });

export const revCloudsCommand: DraftCommandDef = {
  id: 'revclouds',
  aliases: ['CLOUDS'],
  labelKey: 'revclouds.cmd',
  takesArgs: true,
  projectWide: true,
  create: noCreate,
  run(ctx, args) {
    const words = args.trim().toUpperCase().split(/\s+/).filter((w) => w !== '');
    const [verb, ...rest] = words;
    const flags = new Set(rest);
    const known = new Set(['ALL', 'HAND', 'CONFIRM']);
    if (!['HIDE', 'SHOW', 'DELETE'].includes(verb ?? '') || rest.some((w) => !known.has(w)) || (verb !== 'DELETE' && (flags.has('HAND') || flags.has('CONFIRM')))) {
      ctx.say('revclouds.msg.usage', { arg: args.trim() });
      return;
    }
    const all = flags.has('ALL');
    const scope: CloudScope = all ? ALL_CLOUDS : cloudScopeOf(ctx.viewId);
    const where = all ? 'revclouds.where.all' : !scope.all && scope.sheetId ? 'revclouds.where.sheet' : 'revclouds.where.here';
    const place = resolve(where, {});
    if (verb === 'HIDE' || verb === 'SHOW') {
      setCloudsHidden(scope, verb === 'HIDE');
      ctx.say(verb === 'HIDE' ? 'revclouds.msg.hidden' : 'revclouds.msg.shown', { where: place });
      return;
    }
    const byHand = flags.has('HAND');
    const count = cloudsIn(scope, byHand).length;
    if (count === 0) {
      ctx.say('revclouds.msg.none', { where: place });
      return;
    }
    if (all && byHand && !flags.has('CONFIRM')) {
      ctx.say('revclouds.msg.confirm', { count });
      return;
    }
    ctx.say('revclouds.msg.deleted', { count: deleteClouds(scope, byHand), where: place });
  },
};

export const draftCommands: readonly DraftCommandDef[] = [revCloudsCommand];
