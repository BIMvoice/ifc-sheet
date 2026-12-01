/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * #970: the engine prints no cloud of a drawing that hides the Revisions layer, so the command line's and MCP's
 * set exports (PDF, SVG, DXF) leave out what the app's sheet leaves out, and one drawing's switch does not touch another's.
 */

import { describe, expect, it } from 'vitest';
import type { ProjectView, SheetViewport } from './document.js';
import type { DraftEntity, DraftLayer } from './draft-types.js';
import { viewportAnnotations, type SheetAnnotations } from './sheet-annotations.js';

const layers: DraftLayer[] = [{ id: 'revisions', name: 'Revisions', color: '#dc2626', visible: true, locked: false }];
const ring = [{ x: 0, y: 0 }, { x: 4, y: 0 }, { x: 4, y: 2 }, { x: 0, y: 2 }];
const cloud = (viewId: string): DraftEntity => ({ id: `c-${viewId}`, viewId, layerId: 'revisions', shape: { type: 'polyline', pts: ring, closed: true }, params: { revision: 'whatchanged' } });
const view = (id: string, hiddenLayers?: string[]) => ({ id, name: id, kind: 'plan', createdAt: 0, ...(hiddenLayers ? { hiddenLayers } : {}) }) as ProjectView;
const viewport = (viewId: string) => ({ id: `vp-${viewId}`, viewId, x: 100, y: 100, scale: 100 }) as unknown as SheetViewport;

const strokesOf = (v: ProjectView, vp: SheetViewport = viewport(v.id)) => viewportAnnotations(
  { view: v, vp, at: (p) => ({ x: 100 + p.x, y: 100 - p.y }), frame: { kx: 1, ky: -1 }, box: null },
  { drafts: [cloud('v1'), cloud('v2')], layers, groups: [], book: { textStyles: [], dimStyles: [] }, locale: 'en' } as unknown as SheetAnnotations,
).strokes.length;

describe('revision clouds on a printed sheet', () => {
  it('print while the drawing shows them', () => {
    expect(strokesOf(view('v1'))).toBeGreaterThan(0);
  });

  it('are left out of a drawing that hides the Revisions layer, and only of that one', () => {
    expect(strokesOf(view('v1', ['revisions']))).toBe(0);
    expect(strokesOf(view('v2', []))).toBeGreaterThan(0);
  });
});
