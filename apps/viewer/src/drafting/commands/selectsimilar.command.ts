/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * SELECTSIMILAR / SIM (#981): from what is selected (or the next object clicked), select every object of the same kind on this
 * drawing that is visible and on an unlocked layer. The rule is `../select-similar.ts`: by default the kind and the property that
 * makes it that thing (a hatch's pattern, a tag's type, a text's or dimension's style, a line's layer and line type).
 * Typed (or clicked) choices change it: KIND keeps only the kind, LAYER and TEXT add the same layer or words, and ALL also counts
 * the like objects on the other drawings. The selection is per drawing, so ALL does not select across drawings: it says how many
 * more there are. The objects selected are then edited together by everything that edits a selection.
 */

import { useProjectStore } from '@/project/project-store';
import { DEFAULT_SIMILAR, selectablePool, similarTo, type SimilarOptions } from '../select-similar';
import { withSectionParts } from '../section-symbol';
import type { DraftEntity } from '../types';
import type { DraftCommandDef } from './types';

const OPTIONS = { KIND: 'property', LAYER: 'layer', TEXT: 'text' } as const satisfies Record<string, keyof SimilarOptions>;

export const selectSimilarCommand: DraftCommandDef = {
  id: 'selectsimilar',
  aliases: ['SELECTSIMILAR', 'SIM'],
  labelKey: 'drafting.cmd.selectSimilar',
  create(ctx) {
    const opts: SimilarOptions = { ...DEFAULT_SIMILAR };
    let everywhere = false;
    const chosen = ctx.selection();
    let sources: DraftEntity[] = ctx.entities().filter((e) => chosen.has(e.id));
    let count = 0;
    let elsewhere = 0;

    const layers = () => useProjectStore.getState().draftLayers;
    const here = (o: SimilarOptions): number => (sources.length ? similarTo(sources, ctx.entities(), layers(), o).length : 0);
    const other = (o: SimilarOptions): number => {
      if (!sources.length) return 0;
      const rest = useProjectStore.getState().drafts.filter((d) => d.viewId !== ctx.viewId);
      return similarTo(sources, selectablePool(rest, layers()), layers(), o).length;
    };

    function apply(): void {
      if (!sources.length) return;
      const pool = ctx.entities();
      const found = similarTo(sources, pool, layers(), opts);
      const all = withSectionParts(new Set(found.map((e) => e.id)), pool);
      ctx.setSelection(all);
      count = all.size;
      elsewhere = everywhere ? other(opts) : 0;
      ctx.say('drafting.msg.similarSelected', { count });
      if (everywhere) ctx.say(elsewhere > 0 ? 'drafting.msg.similarElsewhere' : 'drafting.msg.similarNoneElsewhere', { count: elsewhere });
    }
    apply();

    return {
      prompt: () => (sources.length === 0
        ? { key: 'drafting.prompt.similarPick' }
        : {
          key: 'drafting.prompt.similar',
          params: { count, kind: opts.property ? 1 : 0 },
          choices: [
            { value: 'KIND', count: here({ ...opts, property: !opts.property }) },
            { value: 'LAYER', count: here({ ...opts, layer: !opts.layer }) },
            { value: 'TEXT', count: here({ ...opts, text: !opts.text }) },
            { value: 'ALL', count: everywhere ? elsewhere : other(opts) },
          ],
        }),
      input: () => 'pick',
      basePoint: () => null,
      onPick(entity) {
        sources = [entity];
        apply();
        return 'continue';
      },
      onKeyword(word) {
        if (word === 'ALL') {
          everywhere = !everywhere;
          apply();
          return 'continue';
        }
        const key = (OPTIONS as Record<string, keyof SimilarOptions>)[word];
        if (!key) return undefined;
        opts[key] = !opts[key];
        apply();
        return 'continue';
      },
      onEnter: () => 'done',
    };
  },
};

/** Found by `./registry.ts` (every `*.command.ts`), not listed there. */
export const draftCommands: readonly DraftCommandDef[] = [selectSimilarCommand];
