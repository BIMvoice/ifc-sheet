/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */


/**
 * Which mark a drafted entity is part of, as the DXF block its parts go in (DXF audit, marks): a level mark is one entity, so its own
 * block (`LEVEL-<id>`); a derived section line's cut line, arrows, letters and sheet references share its id, one block per plan and
 * section (`SECTION-<plan>-<section>`), and a stored section symbol's parts (linked to their view, `SECTION_LINK`) share one with
 * the sheet reference beside its letter (`SECTION_REFERENCE`); a derived elevation mark's parts share their id up to the part (`ELEVATION-<plan>-<view>`).
 * A block's text is an editable attribute tagged by the mark's kind (`LEVEL`, `SECTION`, `ELEVATION`). The engine's sheet and the app's
 * both tag a part with it (`data-dxf-mark`), so the two DXF writers make the same blocks.
 */

import { SECTION_LINK, SECTION_REFERENCE } from './cross-ref/section-geometry.js';

const ELEVATION_PART = /:elevation:(.+)~xref:(?:\d+|label)$/;
/** A derived section line's part (its link dropped when shown, `crossReferenceMarks`), or the sheet reference beside its letter. */
const SECTION_PART = /:section:(.+):\d+~xref(?:~xref)?$/;

export function dxfMarkOf(e: { id: string; viewId: string; shape: { type: string }; params: Readonly<Record<string, unknown>> }): string | undefined {
  if (e.shape.type === 'level') return `LEVEL-${e.id}`;
  const derived = SECTION_PART.exec(e.id)?.[1];
  if (derived) return `SECTION-${e.viewId}-${derived}`;
  // A stored symbol's parts are linked to their section, the sheet reference beside its letter names it (`SECTION_REFERENCE`).
  const link = e.params[SECTION_LINK] ?? e.params[SECTION_REFERENCE];
  if (typeof link === 'string' && link) return `SECTION-${e.viewId}-${link}`;
  const elevation = ELEVATION_PART.exec(e.id);
  return elevation ? `ELEVATION-${e.viewId}-${elevation[1]}` : undefined;
}

/** A section's sheet reference: a stored symbol's names its section (`SECTION_REFERENCE`), a derived line's is its letter's id and `~xref`. */
const SECTION_REFERENCE_ID = /~xref~xref$/;

/**
 * `dxfMarkOf` as the tags a part carries; none when it is part of no mark. A section's sheet reference is its block's `REFERENCE` field,
 * its letters the `SECTION` fields, so a field is named by what it holds and not by the order a writer meets it in.
 */
export function dxfMarkTag(e: Parameters<typeof dxfMarkOf>[0]): { 'data-dxf-mark'?: string; 'data-dxf-field'?: string } {
  const mark = dxfMarkOf(e);
  if (!mark) return {};
  const reference = typeof e.params[SECTION_REFERENCE] === 'string' || SECTION_REFERENCE_ID.test(e.id);
  return { 'data-dxf-mark': mark, ...(reference ? { 'data-dxf-field': 'REFERENCE' } : {}) };
}

/** The attribute tag of a mark's text: the field its tags name (`REFERENCE`), else its kind (`LEVEL-…` is `LEVEL`). */
export const dxfMarkField = (mark: string, field?: string | null): string => field || mark.slice(0, mark.indexOf('-'));

/**
 * The block names of one file's marks: the kind and the mark's place among the file's marks of that kind (`SECTION-1`), given as each
 * mark is first met. A mark's key holds view and draft ids, made afresh by every build, so a name from it would change on every export.
 * Both DXF writers meet the marks in the order the sheet draws them.
 */
export function dxfMarkNames(): (mark: string) => string {
  const names = new Map<string, string>(), counts = new Map<string, number>();
  return (mark) => {
    let name = names.get(mark);
    if (name === undefined) {
      const kind = dxfMarkField(mark), n = (counts.get(kind) ?? 0) + 1;
      counts.set(kind, n);
      names.set(mark, (name = `${kind}-${n}`));
    }
    return name;
  };
}
