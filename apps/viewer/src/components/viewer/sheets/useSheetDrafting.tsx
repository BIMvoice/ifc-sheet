/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Drafting and annotating on a sheet itself: the sheet is a drafting target
 * like a view (the same session, commands, command line, snaps and undo),
 * drawing in paper millimetres — y down, as the paper SVG — with annotation
 * sizes read ×10 (`attachDraftingView`'s units scale). The entities live on
 * the sheet's id and are drawn into the paper (`SheetPaper`), so they print
 * and export with it; this hook adds the pointer routing and the overlay
 * (preview, snap, cursor, selection).
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useProjectStore } from '@/project/project-store';
import { paperOf } from '@/project/sheets';
import { draftsOfView } from '@/drafting/draft-store';
import { findSnap } from '@/drafting/snaps';
import {
  attachDraftingView, clickDrawing, constrainPoint, cornerDrawing, pickEntity, runningCommand, setAnnotationProviders, setDraftSelection, strokeEnd, strokeMove,
  setWorkPlaneProvider, useDraftingSession,
} from '@/drafting/session';
import { isGeometry, type Pt, type SnapHit, type SnapMode } from '@/drafting/types';
import type { HatchPattern } from '@/drafting/hatch/pattern';
import { DraftOverlay } from '../drafting/DraftOverlay';
import { STROKE_TOLERANCE_PX } from '../drafting/useDraftingPointer';
import { OnDrawingText } from '../drafting/OnDrawingText';

const SNAP_PX = 10;
const PICK_PX = 6;
/** A press let go further than this from where it went down, screen pixels, is a drag. */
const DRAG_PX = 4;
const MODES: ReadonlySet<SnapMode> = new Set(['endpoint', 'intersection', 'midpoint', 'center', 'quadrant', 'perpendicular', 'nearest']);
/** Annotation sizes on paper: millimetres, as on a 1:100 view. */
const SHEET_UNITS = 10;
const NO_SHAPES: never[] = [];

interface Pan { x: number; y: number; k: number }

export function useSheetDrafting(sheetId: string, pan: Pan, extraPatterns: readonly HatchPattern[]) {
  const drafts = useProjectStore((s) => s.drafts);
  const layers = useProjectStore((s) => s.draftLayers);
  const selection = useDraftingSession((s) => s.selection);
  const snapOn = useDraftingSession((s) => s.snap);
  useDraftingSession((s) => s.revision);
  const paperHeight = useProjectStore((s) => { const sheet = s.sheets.find((o) => o.id === sheetId); return sheet ? paperOf(sheet).h : 0; });
  const entities = useMemo(() => draftsOfView(sheetId, drafts, layers), [drafts, layers, sheetId]);
  const shapes = useMemo(() => entities.flatMap((e) => (isGeometry(e.shape) ? [e.shape] : [])), [entities]);
  const [cursor, setCursor] = useState<{ p: Pt; snap: SnapHit | null } | null>(null);

  useEffect(() => {
    // Typed absolute coordinates count from the lower-left corner of the paper.
    attachDraftingView(sheetId, 'down', () => [], SHEET_UNITS, { x: 0, y: paperHeight });
    setWorkPlaneProvider(() => null, () => null);
    setAnnotationProviders(
      () => entities.flatMap((e) => (e.shape.type === 'polyline' && e.shape.closed ? [e.shape.pts] : [])),
      () => 0,
    );
  }, [sheetId, entities, paperHeight]);

  const resolve = useCallback((raw: Pt): { p: Pt; snap: SnapHit | null } => {
    const command = runningCommand();
    if (command?.input() !== 'point') return { p: raw, snap: null };
    const hit = snapOn ? findSnap(raw, shapes, null, { tolerance: SNAP_PX / pan.k, modes: MODES, from: command.basePoint() }) : null;
    return hit ? { p: hit.point, snap: hit } : { p: constrainPoint(raw), snap: null };
  }, [snapOn, shapes, pan.k]);

  /** A press on the paper: true when drafting took it (a running command, or a sheet annotation). */
  const down = (p: Pt, additive: boolean): boolean => {
    const tolerance = PICK_PX / pan.k;
    if (runningCommand()?.input() === 'stroke') {
      stroking.current = true;
      strokeMove(p);
      return true;
    }
    if (runningCommand()) {
      clickDrawing(resolve(p).p, tolerance, additive);
      // A step that takes a box (TEXT's paragraph, #978): where the press is let go is the box's other corner.
      pressed.current = runningCommand()?.onCorner ? p : null;
      return true;
    }
    if (pickEntity(p, tolerance)) {
      clickDrawing(p, tolerance, additive);
      return true;
    }
    if (selection.size > 0 && !additive) setDraftSelection(new Set());
    return false;
  };

  const stroking = useRef(false);
  const pressed = useRef<Pt | null>(null);
  /** The press ended: a freehand stroke (#833) is saved, simplified to within half a screen pixel; a box dragged gets its corner (#978). */
  const up = (p: Pt): void => {
    const from = pressed.current;
    pressed.current = null;
    if (from && Math.hypot(p.x - from.x, p.y - from.y) * pan.k > DRAG_PX) cornerDrawing(resolve(p).p);
    if (!stroking.current) return;
    stroking.current = false;
    strokeMove(p);
    strokeEnd(STROKE_TOLERANCE_PX / pan.k);
  };

  const move = (p: Pt): boolean => {
    if (stroking.current) strokeMove(p);
    const running = runningCommand() !== null;
    setCursor(running ? resolve(p) : null);
    return running;
  };

  const command = runningCommand();
  const preview = command && cursor && command.preview ? command.preview(cursor.p) : NO_SHAPES;
  const transform = { scale: pan.k, x: pan.x, y: pan.y };
  // The words of a new text are written on the paper where they print (#168).
  const overlay = (
    <>
    <DraftOverlay
      entities={entities.filter((e) => selection.has(e.id))}
      layers={layers}
      selection={selection}
      hoverId={null}
      preview={preview}
      snap={cursor?.snap ?? null}
      cursor={cursor?.p ?? null}
      window={null}
      highlight={NO_SHAPES}
      extraPatterns={extraPatterns}
      transform={transform}
      axis="down"
      paperUnit={1}
    />
    <OnDrawingText transform={transform} axis="down" />
    </>
  );
  return { entities, down, move, up, overlay, drafting: command !== null };
}
