/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * LEVELALL: a level mark at each storey level a section or elevation shows and
 * at the top of the building, aligned on one vertical line outside the
 * building (the engine's `planLevelAll`). The marks keep their references, so they
 * follow the model; one undo step; a second run adds only what is missing.
 */

import { annotationScreenRight } from '@/drafting/annotation';
import { textWidthEm } from '@/drafting/text-width';
import { getLocale } from '@/i18n';
import { labelElementByGlobalId } from '@/labels/label-element';
import { rectsOf } from '@/labels/label-annotations';
import { elementWords, planLevelAll, type LevelAllInputs } from '@bimvoice/ifcsheet';
import { paperUnitOf, styledParams } from '@/project/drafting-standards';
import { renderIdGlobalId } from '@/project/element-guid';
import { useProjectStore } from '@/project/project-store';
import { currentSheetLocale } from '@/project/units-and-numbers';
import { freshProjectId } from '@/project/view-defaults';
import { placeAllStep } from './place-all';
import type { DraftCommandDef, DraftContext } from './types';

/** LEVELALL's complete inputs on the view `ctx` is on. */
export function levelAllInputs(ctx: DraftContext, newId: () => string): LevelAllInputs {
  return {
    kind: ctx.viewKind(),
    crop: ctx.view()?.detail,
    elements: ctx.viewElements(),
    levels: useProjectStore.getState().levels,
    existing: ctx.entities(),
    rectsOf,
    heightAt: (p) => ctx.levelAt(p),
    describe: (renderId) => {
      const guid = renderIdGlobalId(renderId);
      return guid ? elementWords(labelElementByGlobalId(guid)) : null;
    },
    // The figure and the storey's name are measured with the browser's font, the way the sheet prints them (#979).
    widthOf: textWidthEm,
    screenRight: annotationScreenRight(),
    locale: currentSheetLocale(getLocale()),
    placement: { viewId: ctx.viewId, layerId: ctx.layerId, textHeight: ctx.settings.textHeight, textStyle: ctx.settings.currentTextStyle, dimStyle: ctx.settings.currentDimStyle, paperUnit: paperUnitOf(ctx.viewId) },
    styled: styledParams,
    newId,
  };
}

export const levelAllCommand: DraftCommandDef = {
  id: 'levelall',
  aliases: ['LEVELALL', 'LVL'],
  labelKey: 'drafting.cmd.levelAll',
  // The marks are drawn faintly first; Enter or a click places them (`placeAllStep`).
  create: () => ({ prompt: () => ({ key: 'drafting.cmd.levelAll' }), input: () => 'point', basePoint: () => null, onEnter: () => 'done' }),
  start: (ctx) => {
    const { add, messages } = planLevelAll(levelAllInputs(ctx, () => freshProjectId('draft')));
    return placeAllStep(ctx, { add, messages });
  },
};
