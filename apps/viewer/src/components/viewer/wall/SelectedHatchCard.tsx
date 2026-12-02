/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The card for a hatched zone already drawn: with no tool running and a hatch
 * chosen, its pattern, scale and angle are the card (the tool's own card sets
 * only the next zone). It gives way to nothing: no hatch chosen, no card.
 *
 * It offers which hatches the change reaches (#984): this one, all joined to it, all of its material, all with its pattern on its
 * drawing; the change is one undoable edit however many it reaches. The choice starts at "this" for every new choice of hatch.
 */

import { useMemo, useState } from 'react';
import { hatchSourceOf } from '@bimvoice/ifcsheet/hatch';
import { useTranslation } from '@/i18n';
import { useDraftingSession } from '@/drafting/session';
import { activeWorkPlane, cutFacesOfView } from '@/drafting/session-providers';
import { HATCH_CHANGE_SCOPES, hatchMaterialOf, hatchesInScope, type HatchChangeScope, type HatchEntity } from '@/drafting/hatch/hatch-scope';
import { useProjectStore } from '@/project/project-store';
import { HatchSettings, hatchesOf } from './HatchSettings';
import { HatchChangeScopeChooser } from './HatchScope';
import { WALL_CARD, WALL_CARD_TITLE, WALL_EYEBROW } from './wall-type';

/** The chosen hatches, or none (also a hook of its own: the caller decides which card shows). */
export function useSelectedHatches(): ReturnType<typeof hatchesOf> {
  const selection = useDraftingSession((s) => s.selection);
  const drafts = useProjectStore((s) => s.drafts);
  return useMemo(() => hatchesOf(drafts.filter((d) => selection.has(d.id))), [drafts, selection]);
}

export function SelectedHatchCard({ hatches, drawingOn }: { hatches: ReturnType<typeof useSelectedHatches>; drawingOn?: string | null }) {
  const { t } = useTranslation();
  return (
    <aside className={WALL_CARD}>
      <p className={WALL_EYEBROW}>{drawingOn ? t('wall.draw.onDrawing', { name: drawingOn }) : t('wall.draw.onSheet')}</p>
      <h2 className={WALL_CARD_TITLE}>{t('wall.draw.hatch')}</h2>
      <HatchChange key={hatches.map((h) => h.id).join(',')} hatches={hatches} />
    </aside>
  );
}

/** The scope chooser and the fields, for one choice of hatches (remounted when the choice changes, so it starts at "this"). */
export function HatchChange({ hatches }: { hatches: readonly HatchEntity[] }) {
  const { t } = useTranslation();
  const drafts = useProjectStore((s) => s.drafts);
  const [scope, setScope] = useState<HatchChangeScope>('this');
  const reach = useMemo(() => {
    // The cut faces of the drawing in front tell the material under a hatch that did not record one.
    const front = activeWorkPlane().view?.id;
    const faces = front && hatches.every((h) => h.viewId === front) ? cutFacesOfView() : [];
    const materialOf = (h: HatchEntity) => hatchMaterialOf(h, faces);
    return Object.fromEntries(HATCH_CHANGE_SCOPES.map((s) => [s, hatchesInScope(hatches, drafts, s, materialOf)])) as Record<HatchChangeScope, HatchEntity[]>;
  }, [hatches, drafts]);
  const counts = Object.fromEntries(HATCH_CHANGE_SCOPES.map((s) => [s, reach[s].length])) as Record<HatchChangeScope, number>;
  // The hatches chosen first: the fields show the one clicked.
  const chosen = new Set(hatches.map((h) => h.id));
  const targets = [...hatches, ...reach[scope].filter((h) => !chosen.has(h.id))];
  const followed = hatches.length === 1 ? hatchSourceOf(hatches[0].params) : null;
  return (
    <>
      <HatchChangeScopeChooser scope={scope} counts={counts} onScope={setScope} />
      {followed ? <p className="mb-0 mt-2 text-xs text-sky-200">{t('hatchJoined.follows', { count: followed.guids.length })}</p> : null}
      <HatchSettings selected={targets} />
    </>
  );
}
