/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Door and window tags on elevations and sections (#1028), on AC20-FZK-Haus through the app's own TAGALL, with no view open
 * (`runCommandOnView`, what "Annotate the set" runs). Before, TAGALL on an elevation placed nothing and on a section the room
 * tags alone. Now each has one mark for every door and window it shows, beside it and over no other; a second run adds none;
 * and a mark moved away from its window follows its label type's leader option: none when the type says never.
 */

import '@/test/setup-dom.js';
import { after, before, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { Drawing2D } from '@ifc-lite/drawing-2d';
import { MARK_TYPE_ID, rectRingGap, rectsOverlap, ringBounds, type ViewElement } from '@bimvoice/ifcsheet';
import { contextForView, runCommandOnView, type AnnotatableView } from '@/annotate-set/run-view';
import { setExtent } from '@/draft-set/body';
import { withAnnotationScreenUp } from '@/drafting/annotation';
import { draftsOfView } from '@/drafting/draft-store';
import type { DraftEntity } from '@/drafting/types';
import { textRect } from '@/labels/label-attach';
import { labelElementByGlobalId } from '@/labels/label-element';
import { settleLabels } from '@/labels/label-sync';
import { publishDrawingRuntime } from '@/lib/drawing/drawing-runtime';
import { mergedSectionBounds } from '@/lib/section/section-distance';
import { paperUnitOf } from '@/project/drafting-standards';
import { renderIdGlobalId } from '@/project/element-guid';
import { modelLevels } from '@/project/model-levels';
import { resetProject, syncProjectWithModels, useProjectStore } from '@/project/project-store';
import type { ProjectView } from '@/project/types';
import { viewScreenUp } from '@/project/view-screen-up';
import { startSet } from '@/set-template/start';
import { useViewerStore } from '@/store';
import { FZK_HAUS, loadPlanModel, planModelMissing, type LoadedPlanModel } from '@/test/discipline-plan-fixture';

/** A door or window seen beyond the cut shows its face from this width and height, metres: the engine's rule, restated. */
const FACE_MIN = 0.2;

describe('door and window tags on elevations and sections (#1028), on AC20-FZK-Haus', { skip: planModelMissing(FZK_HAUS) }, () => {
  let model: LoadedPlanModel;
  let sideViews: AnnotatableView[];
  const drawings = new Map<string, Drawing2D>();

  /** The drawing as the app stores it: no IfcSpace (the viewer hides them), and no hidden line, which the test generator emits and the app's elevation of this house does not draw. */
  const asStored = (drawing: Drawing2D): Drawing2D => ({ ...drawing, cutPolygons: drawing.cutPolygons.filter((p) => p.ifcType !== 'IfcSpace'), lines: drawing.lines.filter((l) => l.visibility !== 'hidden' && !/^ifcspace$/i.test(model.classOf(l.entityId))) });
  const isOpening = (e: ViewElement) => /^ifc(door|window)/i.test(model.classOf(e.renderId));
  /** The doors and windows the view shows: cut, or with a face seen. */
  const shown = (view: AnnotatableView): ViewElement[] => contextForView(view, drawings.get(view.id)!, () => {}).viewElements().filter((e) => {
    const b = ringBounds(e.ring);
    return isOpening(e) && (e.cut === true || Math.min(b.x1 - b.x0, b.y1 - b.y0) >= FACE_MIN);
  });
  const marks = (viewId: string) => draftsOfView(viewId).filter((d) => d.params.atype === MARK_TYPE_ID);
  const tag = (view: AnnotatableView) => runCommandOnView(view, drawings.get(view.id)!, 'tagall');
  /** A mark's own box (its text and frame, not its leader), measured in its view. */
  const boxOf = (d: DraftEntity) => {
    if (d.shape.type !== 'text') throw new Error('a mark is a text');
    const shape = d.shape;
    return withAnnotationScreenUp(viewScreenUp(d.viewId), () => textRect(shape));
  };
  const leaderOf = (d: DraftEntity) => (d.shape.type === 'text' ? d.shape.leader : undefined);
  const settled = (d: DraftEntity): DraftEntity => settleLabels([d], useProjectStore.getState().annotationTypes ?? [], labelElementByGlobalId, 'en', (viewId) => paperUnitOf(viewId), (viewId) => viewScreenUp(viewId))[0]!;

  before(async () => {
    model = await loadPlanModel(FZK_HAUS);
    const geometryResult = [...useViewerStore.getState().models.values()][0].geometryResult;
    publishDrawingRuntime({ geometryResult, sourceCoordinateInfo: undefined, generateDrawing: async () => {}, isRegenerating: false });
    resetProject();
    syncProjectWithModels([{ key: 'm', name: 'm' }], modelLevels('m'));
    const meshes = geometryResult?.meshes ?? [];
    const { models } = useViewerStore.getState();
    const extent = setExtent(useProjectStore.getState().levels, meshes, mergedSectionBounds(models, geometryResult)).extent;
    assert.ok(startSet(meshes, extent), 'the Wall lays out a set');
    const views = useProjectStore.getState().views as ProjectView[];
    sideViews = views.filter((v): v is AnnotatableView => v.kind === 'elevation' || v.kind === 'section');
    for (const v of sideViews) drawings.set(v.id, asStored(await model.planOf(v)));
    assert.ok(sideViews.some((v) => v.kind === 'elevation') && sideViews.some((v) => v.kind === 'section'), 'the set has elevations and a section');
  });
  after(() => publishDrawingRuntime(null));
  beforeEach(() => useProjectStore.setState({ drafts: [] }));

  it('gives an elevation and a section one tag for each door and window it shows', () => {
    const tagged = { elevation: 0, section: 0 };
    for (const view of sideViews) {
      tag(view);
      const want = shown(view).map((e) => renderIdGlobalId(e.renderId)).sort();
      const got = marks(view.id).map((d) => String(d.params.labelOf)).sort();
      assert.deepEqual(got, want, `${view.name}: one tag per door and window shown`);
      tagged[view.kind as 'elevation' | 'section'] += got.length;
    }
    assert.ok(tagged.elevation > 0, 'the elevations have door and window tags');
    assert.ok(tagged.section > 0, 'the sections have door and window tags');
  });

  it('stands each tag beside its door or window, over no other door or window and over no other tag', () => {
    for (const view of sideViews) {
      tag(view);
      const openings = shown(view);
      const placed = marks(view.id);
      for (const d of placed) {
        const own = openings.find((e) => renderIdGlobalId(e.renderId) === d.params.labelOf)!;
        const box = boxOf(d);
        const name = `${view.name}: the tag "${d.shape.type === 'text' ? d.shape.text : ''}"`;
        const gap = rectRingGap(box, own.ring);
        assert.ok(gap > 0, `${name} stands off its element`);
        assert.ok(gap < 1, `${name} stands beside its element (${gap.toFixed(2)} m away)`);
        assert.deepEqual(openings.filter((e) => e !== own && rectsOverlap(box, ringBounds(e.ring))).map((e) => model.classOf(e.renderId)), [], `${name} lies over no other door or window`);
      }
      const texts = draftsOfView(view.id).filter((d) => d.shape.type === 'text');
      for (const d of placed) for (const other of texts) {
        if (other.id !== d.id) assert.ok(!rectsOverlap(boxOf(d), boxOf(other)), `${view.name}: the tag of ${String(d.params.labelOf)} lies over the tag of ${String(other.params.labelOf)}`);
      }
    }
  });

  it('adds nothing on a second run', () => {
    for (const view of sideViews) {
      tag(view);
      const before = draftsOfView(view.id).length;
      const again = tag(view);
      assert.equal(draftsOfView(view.id).length, before, view.name);
      assert.equal(again.added, 0, view.name);
    }
  });

  it('a tag moved away from its window on an elevation follows its type: a leader by default, none when the type says never', () => {
    const elevation = sideViews.find((v) => v.kind === 'elevation' && shown(v).length > 0);
    assert.ok(elevation, 'an elevation shows a door or a window');
    tag(elevation);
    const mark = marks(elevation.id).find((d) => !leaderOf(d));
    assert.ok(mark, 'a tag stands beside its window, with no leader');
    assert.equal(leaderOf(settled(mark)), undefined, 'and settling it where it stands gives it none');
    if (mark.shape.type !== 'text') throw new Error('a mark is a text');
    const movedShape = { ...mark.shape, p: { x: mark.shape.p.x + 3, y: mark.shape.p.y + 3 } };
    const away: DraftEntity = { ...mark, shape: movedShape };
    assert.ok(leaderOf(settled(away)), 'moved three metres off, with the standard type (a leader once displaced): a leader');
    const types = useProjectStore.getState().annotationTypes ?? [];
    useProjectStore.setState({ annotationTypes: types.map((t) => (t.id === MARK_TYPE_ID && t.label ? { ...t, label: { ...t.label, leader: 'never' as const } } : t)) });
    assert.equal(leaderOf(settled(away)), undefined, 'the type says never: no leader, moved or not');
    assert.equal(leaderOf(settled({ ...away, shape: { ...movedShape, leader: { x: 0, y: 0 } } })), undefined, 'and one it carried is taken off');
  });
});
