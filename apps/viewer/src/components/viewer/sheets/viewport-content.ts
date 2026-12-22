/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/** What a sheet's viewport shows (`useSheetContent`), as `SheetPaper` draws it. */

import type { Drawing2D } from '@ifc-lite/drawing-2d';
import type { DraftEntity } from '@/drafting/types';
import type { ProjectView, ViewRaster } from '@/project/types';
import type { PlanOverlay } from '@/project/plan-overlays';
import type { ScheduleLayout } from '@/joinery/schedule-layout';
import type { CivilLayout } from '@/civil/civil-drawings';
import type { LegendLayout } from '@/legend/legend-layout';
import type { SiteContent } from '../siteplan/useSheetSite';
import type { EntityStyleOf } from '@/project/model-styles';

export interface ViewportContent {
  view: ProjectView | undefined;
  drawing: Drawing2D | null;
  drafts: DraftEntity[];
  /** The drawing's number on this sheet, printed in its title. */
  drawingNumber?: string;
  /** The boxes of the cross-reference marks round the plan, drawing metres: the title keeps clear of them (`viewTitleLayout`). */
  markBoxes?: readonly { min: { x: number; y: number }; max: { x: number; y: number } }[];
  /** A plan's symbols and roof lines by pen, drawing units. */
  overlays?: PlanOverlay[];
  /** A joinery schedule placed here instead of a view (paper millimetres). */
  schedule?: ScheduleLayout;
  /** A road drawing (profile / cross sections) placed here instead of a view (paper millimetres). */
  civil?: CivilLayout;
  /** A legend placed here instead of a view (paper millimetres). */
  legend?: LegendLayout;
  /** A site plan's plot, footprint, setbacks and areas (`siteplan/`). */
  site?: SiteContent;
  /** Each drawing entity's model style (`project/model-styles.ts`); absent: every model draws normally. */
  styleOf?: EntityStyleOf;
  /** A 3D view printed as a raster capture of the viewport, instead of drawn lines. */
  raster?: ViewRaster;
  /**
   * A plan of a sheet waiting for all its plans before it is sized (`awaitsPlanSlots`): not drawn yet. `label` on the first,
   * which says so in the middle of the drawing area; `quiet` on the others.
   */
  held?: 'label' | 'quiet';
  /**
   * The view's drawing is being styled between two renders (the issue's sliced capture, `paper-capture.ts`): the viewport is
   * not drawn at all until it is there, so each of its elements is first put in the page as it will be read.
   */
  pending?: true;
}
