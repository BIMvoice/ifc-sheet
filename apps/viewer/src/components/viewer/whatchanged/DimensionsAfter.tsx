/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The dimensions after a new version of the model, in the What changed panel: how many were measured again, and the ones drawn by
 * hand that nobody checked, with a button for each drawing that opens it with them selected.
 */

import { showAnnotations } from '@/check/go';
import { useTranslation } from '@/i18n';
import { useProjectStore } from '@/project/project-store';
import { sheetsShowing } from '@/project/sheets';
import type { RenewedDimensions } from '@/whatchanged/renew-dimensions';
import { dimensionLines } from '@/whatchanged/say';
import { wallNav } from '../wall/finding-actions';
import { WALL_PILL } from '../wall/wall-type';

export function DimensionsAfter({ dimensions, onClose }: { dimensions: RenewedDimensions | null; onClose: () => void }) {
  const { t } = useTranslation();
  const sheets = useProjectStore((s) => s.sheets);
  if (!dimensions) return null;
  // A drawing on no sheet has no place on the Wall to open it at.
  const shown = dimensions.byHand.filter((v) => sheetsShowing(v.viewId, sheets).length > 0);
  return (
    <>
      {dimensionLines(dimensions).map((line) => <p key={line} className="m-0 mt-1.5 text-sm text-sky-100">{line}</p>)}
      {shown.length > 0 ? (
        <div className="mt-1.5 flex flex-wrap gap-1.5">
          {shown.map((v) => (
            <button key={v.viewId} type="button" className={WALL_PILL} onClick={() => { if (showAnnotations(v.viewId, v.ids, wallNav)) onClose(); }}>
              {t('renewedDimensions.show', { view: v.name, count: v.ids.length })}
            </button>
          ))}
        </div>
      ) : null}
    </>
  );
}
