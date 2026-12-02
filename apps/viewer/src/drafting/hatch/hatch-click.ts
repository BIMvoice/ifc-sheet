/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * What one click of HATCH fills (#985): the closed area there (as always), the cut element there and every cut element joined to it,
 * or every cut face of its material on the drawing; the last two as ONE hatch over the union. A hatch over cut elements records
 * them (`hatchSourceParams`), and so does an area that is one element's cut face, so the hatch follows the model (#988).
 */

import { cutFaceAt, cutHatchAt, elementSourceAt, hatchSourceParams, type HatchScope } from '@bimvoice/ifcsheet/hatch';
import type { TranslationKey } from '@/i18n';
import type { DraftContext } from '../commands/types';
import type { Pt } from '../types';
import { regionAt } from './region';

export type HatchClick =
  | { loops: Pt[][]; params: Record<string, string>; elements: number }
  | { say: TranslationKey };

export function hatchClick(ctx: Pick<DraftContext, 'closedLoops' | 'cutFaces'>, p: Pt, scope: HatchScope): HatchClick {
  const faces = ctx.cutFaces?.() ?? [];
  if (scope !== 'area') {
    if (cutFaceAt(p, faces) < 0) return { say: 'hatchJoined.msg.noCut' };
    const made = cutHatchAt(p, faces, scope);
    if (!made) return { say: 'hatchJoined.msg.noMaterial' };
    return { loops: made.loops, params: hatchSourceParams(made.source), elements: made.source.guids.length };
  }
  const loops = regionAt(p, ctx.closedLoops());
  if (!loops) return { say: 'drafting.msg.noRegion' };
  const source = elementSourceAt(p, loops[0], faces);
  return { loops, params: source ? hatchSourceParams(source) : {}, elements: 0 };
}

/** The scope a word typed at HATCH chooses: AREA, JOINED (J), MATERIAL (MAT); null for any other word. */
export function hatchScopeOfWord(word: string): HatchScope | null {
  if (word === 'AREA') return 'area';
  if (word === 'JOINED' || word === 'J') return 'joined';
  if (word === 'MATERIAL' || word === 'MAT') return 'material';
  return null;
}
