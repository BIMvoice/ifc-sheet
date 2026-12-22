/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * #960: coverings are a category of their own. A file from before, where `other` is hidden or restyled, still draws its coverings
 * so; a file from after, hiding only `other`, does not hide them on reopen.
 */

import { describe, expect, it } from 'vitest';
import { VIEW_CATEGORY_CLASSES, hiddenClassesOf, resolveViewGraphics } from './view-templates.js';
import { readGraphics } from './view-graphics-read.js';
import { readViewTemplate } from './view-templates-read.js';
import { withCoveringsMark } from './category-coverings.js';

const ids = VIEW_CATEGORY_CLASSES.map((c) => c.id);
const roundTrip = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

describe('coverings as a category (#960)', () => {
  it('is listed before `other`, holds IfcCovering and no other category does', () => {
    expect(ids.indexOf('coverings')).toBeGreaterThan(-1);
    expect(ids.indexOf('coverings')).toBeLessThan(ids.indexOf('other'));
    expect(VIEW_CATEGORY_CLASSES.find((c) => c.id === 'coverings')?.classes).toEqual(['IfcCovering']);
    expect(VIEW_CATEGORY_CLASSES.filter((c) => (c.classes as readonly string[]).includes('IfcCovering')).map((c) => c.id)).toEqual(['coverings']);
  });

  it('hiding it hides IfcCovering and nothing else', () => {
    expect([...hiddenClassesOf({ categories: { coverings: { visible: false } } })]).toEqual(['IFCCOVERING']);
  });

  it('a file from before: `other` hidden or restyled still hides or restyles the coverings', () => {
    const hidden = readGraphics({ categories: { other: { visible: false } } });
    expect(hiddenClassesOf(hidden)).toContain('IFCCOVERING');
    expect(hiddenClassesOf(hidden)).toContain('IFCPLATE');
    const heavy = readGraphics({ categories: { other: { lineWeight: 'heavy', lineColor: '#ff0000' }, walls: { visible: false } } });
    expect(heavy.categories?.coverings).toEqual({ lineWeight: 'heavy', lineColor: '#ff0000' });
    expect(heavy.categories?.other).toEqual(heavy.categories?.coverings);
  });

  it('a template from before follows the same rule, and a view over it draws as before', () => {
    const template = readViewTemplate({ id: 't', name: 'Plans', kind: 'plan', graphics: { categories: { other: { visible: false } } } })!;
    const drawn = resolveViewGraphics({ templateId: 't', graphics: undefined }, [template]);
    expect(hiddenClassesOf(drawn)).toContain('IFCCOVERING');
  });

  it('a file from before with nothing on `other` gains no coverings entry', () => {
    expect(readGraphics({ categories: { walls: { visible: false } } }).categories).toEqual({ walls: { visible: false } });
  });

  it('a file from after, hiding only `other`, keeps the coverings after save and reopen', () => {
    const saved = roundTrip({ categories: withCoveringsMark({ other: { visible: false } }) });
    expect(saved.categories).toHaveProperty('coverings');
    const reopened = readGraphics(saved);
    expect(hiddenClassesOf(reopened)).toContain('IFCPLATE');
    expect(hiddenClassesOf(reopened)).not.toContain('IFCCOVERING');
    // Read, saved and read again: nothing moves.
    expect(readGraphics(roundTrip(reopened) as Record<string, unknown>)).toEqual(reopened);
  });

  it('a file from after, hiding both, keeps both', () => {
    const reopened = readGraphics(roundTrip({ categories: { other: { visible: false }, coverings: { visible: false } } }));
    expect(hiddenClassesOf(reopened)).toEqual(new Set(['IFCCOVERING', 'IFCBUILDINGELEMENTPROXY', 'IFCPLATE', 'IFCFOOTING', 'IFCPILE']));
  });

  it('a file from after, showing coverings that a template hides, keeps the override', () => {
    const template = readViewTemplate({ id: 't', name: 'Plans', kind: 'plan', graphics: { categories: { coverings: { visible: false } } } })!;
    const view = readGraphics({ categories: { other: { lineWeight: 'heavy' }, coverings: { visible: true } } });
    expect(hiddenClassesOf(resolveViewGraphics({ templateId: 't', graphics: view }, [template]))).not.toContain('IFCCOVERING');
  });

  it('the mark is added only where `other` is, and never over an entry', () => {
    expect(withCoveringsMark({ walls: { visible: false } })).toEqual({ walls: { visible: false } });
    expect(withCoveringsMark({ other: { visible: false } })).toEqual({ other: { visible: false }, coverings: {}, foundation: {} });
    const given = { other: { visible: false }, coverings: { lineWeight: 'heavy' as const }, foundation: {} };
    expect(withCoveringsMark(given)).toBe(given);
  });
});
