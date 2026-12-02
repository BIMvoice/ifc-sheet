/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/** Tells `useAnnotateWhere` which sheet is stepped into and which drawings are in front or picked on it (#989); leaves it on unmount. */

import { useEffect } from 'react';
import type { SheetViewport } from '@/project/types';
import { useAnnotateWhere } from './scope';

export function useAnnotateWhereSheet(sheetId: string, viewports: readonly SheetViewport[], picked: readonly string[], inFront: string | null): void {
  const drawingIds = inFront ? [inFront] : picked.flatMap((id) => viewports.find((v) => v.id === id)?.viewId ?? []);
  const key = drawingIds.join('|');
  useEffect(() => {
    useAnnotateWhere.setState({ sheetId, drawingIds: key ? key.split('|') : [] });
  }, [sheetId, key]);
  useEffect(() => () => useAnnotateWhere.setState({ sheetId: null, drawingIds: [] }), []);
}
