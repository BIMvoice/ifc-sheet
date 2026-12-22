/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Foundations: a category and pen of their own. IfcFooting and IfcPile leave `other`; a cut one takes the heavy pen, and an
 * older file that hides or restyles `other` still does so to them.
 */

import { describe, expect, it } from 'vitest';
import { categoryIdOf } from './element-graphics.js';
import { PEN_TABLE, viewStyler, type StyleItem } from './view-style.js';
import { VIEW_CATEGORY_CLASSES, hiddenClassesOf } from './view-templates.js';
import { readGraphics } from './view-graphics-read.js';
import { withCoveringsMark } from './category-coverings.js';

const face = (ifcType: string): StyleItem => ({ entityId: 1, ifcType });
const line = (ifcType: string, category: string): StyleItem => ({ entityId: 1, ifcType, category, visibility: 'visible' });

describe('foundations: a category and pen of their own', () => {
  it('foundations: a category and pen of their own holds IfcFooting and IfcPile, and `other` holds neither', () => {
    expect([categoryIdOf('IfcFooting'), categoryIdOf('IFCPILE')]).toEqual(['foundation', 'foundation']);
    expect(VIEW_CATEGORY_CLASSES.find((c) => c.id === 'other')?.classes).toEqual(['IfcBuildingElementProxy', 'IfcPlate']);
  });

  it('foundations: a category and pen of their own cuts with the heavy pen; seen and hidden lines as other structure', () => {
    const s = viewStyler({ graphics: undefined });
    for (const ifcType of ['IfcFooting', 'IfcPile']) {
      expect(s.face(face(ifcType)).weight).toBe(PEN_TABLE.weights.heavy.cut);
      expect(s.line(line(ifcType, 'cut')).weight).toBe(PEN_TABLE.weights.heavy.cut);
      for (const category of ['projection', 'silhouette', 'hidden']) {
        expect(s.line(line(ifcType, category))).toEqual(s.line(line('IfcColumn', category)));
      }
    }
    // Other elements keep the plain cut pen.
    expect(s.line(line('IfcPlate', 'cut')).weight).toBe(PEN_TABLE.pens.cut);
  });

  it('foundations: a category and pen of their own gives way to the view\'s weight for it', () => {
    const s = viewStyler({ graphics: { categories: { foundation: { lineWeight: 'light' } } } });
    expect(s.line(line('IfcFooting', 'cut')).weight).toBe(PEN_TABLE.weights.light.cut);
  });

  it('foundations: a category and pen of their own follows `other` in a file from before, and not in one from after', () => {
    const before = readGraphics({ categories: { other: { visible: false }, coverings: {} } });
    expect(hiddenClassesOf(before)).toContain('IFCFOOTING');
    expect(hiddenClassesOf(before)).not.toContain('IFCCOVERING');
    const after = readGraphics(JSON.parse(JSON.stringify({ categories: withCoveringsMark({ other: { visible: false } }) })));
    expect(hiddenClassesOf(after)).toContain('IFCPLATE');
    expect(hiddenClassesOf(after)).not.toContain('IFCFOOTING');
  });
});
