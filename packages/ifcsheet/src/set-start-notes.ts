/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * What the command line and the MCP server say about the starting set of a model whose storeys hold nothing drawn, and why a model
 * gives no set at all. The note of the one plan is the app's own sentence (`draftSet.note.noStoreys` in its catalogues; a test holds
 * the two to one text).
 */

import type { SetNote } from './default-set.js';
import type { OpenedModel } from './model.js';

const EN = {
  noStoreys: 'The model has no storeys: one plan is cut at mid-height ({height} m above its lowest point).',
  outside: 'No storey of the model (it has {storeys}) holds an element with geometry: the set is measured on everything the model draws.',
  leftOut: '{count} elements far from the main building were left out when sizing the drawings: {list}.',
};
const RO: typeof EN = {
  noStoreys: 'Modelul nu are niveluri: se secționează un singur plan la mijlocul înălțimii ({height} m peste cel mai de jos punct).',
  outside: 'Niciun nivel al modelului (are {storeys}) nu conține un element cu geometrie: setul este măsurat pe tot ce desenează modelul.',
  leftOut: 'Elemente aflate departe de clădirea principală, lăsate deoparte la dimensionarea desenelor: {count} ({list}).',
};

/** How many elements left out are named; the rest are counted. */
const NAMED = 5;

/** The sentences about how the set of `model` was started; empty for a model whose storeys hold its building. `language` is `ro`; anything else is English. */
export function setStartNotes(model: Pick<OpenedModel, 'storeys' | 'outsideStoreys' | 'farElements'>, notes: readonly SetNote[], language?: string): string[] {
  const words = language === 'ro' ? RO : EN;
  const say = (text: string, params: Record<string, string | number>) => text.replace(/\{(\w+)\}/g, (_, key: string) => String(params[key] ?? ''));
  const out = notes.flatMap((n) => (n.key === 'draftSet.note.noStoreys' ? [say(words.noStoreys, n.params)] : []));
  if (!model.outsideStoreys) return out;
  if (model.storeys.length > 0) out.push(say(words.outside, { storeys: model.storeys.length }));
  const far = model.farElements;
  if (far.length > 0) out.push(say(words.leftOut, { count: far.length, list: far.slice(0, NAMED).map((f) => f.label).join(', ') + (far.length > NAMED ? `, … +${far.length - NAMED}` : '') }));
  return out;
}

/** Why no set can be laid out on `model`, as the end of a sentence that starts with its name. */
export function nothingToDraw(model: Pick<OpenedModel, 'storeys' | 'meshes'>): string {
  const storeys = model.storeys.length;
  const held = storeys === 0 ? '' : `has ${storeys} ${storeys === 1 ? 'storey' : 'storeys'} but `;
  return model.meshes.length === 0
    ? `${held || 'has '}no geometry to lay a drawing set out on`
    : `${held}holds nothing a drawing set draws: its only geometry is of the site, terrain, rooms or openings`;
}
