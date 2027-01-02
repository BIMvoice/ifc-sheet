/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * An origin marker: the object an office models at the project's zero point so that models line up, which the
 * Dutch BIM Basis ILS asks every model to carry. It is a modelling aid, not part of the building, and a drawing
 * that cuts it prints a box beside the building: a sample model's "ROOT nulpunt", a 1 m cube against the corner
 * of its ground floor, stood as an empty square by the plan's title. The models we hold name theirs "ROOT nulpunt",
 * "00_EAU_nulpunt marker EAU" (Dutch) and "Projektnullpunkt_LSBG" (German), each an IfcBuildingElementProxy, so
 * the rule is that class and that word: a proxy named otherwise, or another class named so, is drawn.
 *
 * buildingSMART's sample models name theirs in English: "origin", a 1 m cube 5.8 m beside the house, and "geo-reference", the
 * point that ties the model to the map. Those are common words, so they count only as the whole name: "Original door" and
 * "origin of supply" are drawn. The app drew both markers on the plan of the sample house, and its section lines ran out to
 * the cube, one of them to the sheet's frame.
 */

const MARKER_NAME = /nul{1,2}punk?t|^\s*(?:origin|geo-?reference)\s*$/i;

/** Whether an element of class `type` (any casing) and Name `name` is an origin marker, which no drawing draws. */
export function isOriginMarker(type: string | null | undefined, name: string | null | undefined): boolean {
  return type?.toUpperCase() === 'IFCBUILDINGELEMENTPROXY' && MARKER_NAME.test(name ?? '');
}
