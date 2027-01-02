/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Why a structural, foundation or roof plan draws nothing, asked of the plan's own rule (`disciplineOmits`) and said in one wording by the
 * app, the command line and the MCP server. A model that states LoadBearing FALSE on every wall and slab has an answer; one that leaves
 * the property out has a gap its modeller has to fill. The two are said in different words.
 */

import { disciplineOmits } from './discipline-plan.js';
import type { DisciplineFacts } from './discipline-rule.js';
import type { DisciplineId, ProjectLevel, ProjectView } from './document.js';

/** What the plan leaves out for what its LoadBearing says: `walls`, or the other load-bearing `elements` (slabs, columns, beams) of a storey without walls. */
export interface EmptyDiscipline {
  discipline: DisciplineId;
  /** Of what is counted; null when the storey has nothing the plan could draw, whatever LoadBearing said. */
  of: 'walls' | 'elements' | null;
  /** How many there are, and how many of them say nothing of LoadBearing. */
  total: number;
  silent: number;
}

/** Why `view` draws none of the elements `ids`; null when it draws one of them, is no discipline plan, or there is nothing to ask. */
export function emptyDiscipline(view: ProjectView, levels: readonly ProjectLevel[], ids: Iterable<number>, factsAt: (id: number) => DisciplineFacts | null, silentWallsBear: () => boolean): EmptyDiscipline | null {
  const omits = disciplineOmits(view, levels, factsAt, silentWallsBear);
  const all = [...new Set(ids)];
  if (view.kind !== 'plan' || !view.discipline || !omits || all.length === 0 || all.some((id) => !omits(id))) return null;
  const { discipline } = view;
  // The same rule, were everything stated load-bearing: what it then keeps is there, and left out for what its LoadBearing says.
  const ifBearing = disciplineOmits(view, levels, (id) => { const f = factsAt(id); return f && { ...f, loadBearing: true }; });
  // The parts of a layered wall are one wall, known by its host's id.
  const held = new Map<number, DisciplineFacts>();
  for (const id of all) {
    const facts = factsAt(id);
    if (facts && ifBearing && !ifBearing(id)) held.set(id + (facts.hostOffset ?? 0), facts);
  }
  const walls = [...held.values()].filter((f) => f.className.startsWith('IFCWALL'));
  const counted = walls.length > 0 ? walls : [...held.values()];
  return { discipline, of: walls.length > 0 ? 'walls' : counted.length > 0 ? 'elements' : null, total: counted.length, silent: counted.filter((f) => f.loadBearing === null).length };
}

/** Romanian counts from 20 on with "de" ("20 de pereți"), by the last two digits. */
const roCount = (n: number, one: string, many: string): string => (n === 1 ? one : `${n}${n % 100 >= 1 && n % 100 <= 19 ? '' : ' de'} ${many}`);

function english({ discipline, of, total, silent }: EmptyDiscipline): string {
  if (of === null) {
    return discipline === 'roof' ? 'The model has no roof.'
      : discipline === 'foundation' ? 'The model has no footings, no ground slab and no walls below ground.'
      : 'This storey has no walls, slabs, columns or beams.';
  }
  const where = discipline === 'foundation' ? 'the lowest storey' : 'this storey';
  const noun = of === 'walls' ? ['wall', 'walls'] : ['element', 'elements'];
  if (silent === 0) return `Nothing on ${where} is marked as load-bearing (LoadBearing is FALSE on ${total === 1 ? `its only ${noun[0]}` : `all ${total} ${noun[1]}`}).`;
  return `The model does not say which ${noun[1]} on ${where} are load-bearing (LoadBearing is missing on ${silent} of ${total}). Fill it in where the model was made.`;
}

function romanian({ discipline, of, total, silent }: EmptyDiscipline): string {
  if (of === null) {
    return discipline === 'roof' ? 'Modelul nu are acoperiș.'
      : discipline === 'foundation' ? 'Modelul nu are fundații, placă pe sol sau pereți sub pământ.'
      : 'Acest nivel nu are pereți, plăci, stâlpi sau grinzi.';
  }
  const where = discipline === 'foundation' ? 'cel mai de jos nivel' : 'acest nivel';
  const walls = of === 'walls';
  if (silent === 0) return `Nimic de pe ${where} nu este marcat ca portant (LoadBearing este FALSE la ${walls ? roCount(total, 'singurul perete', 'pereți') : roCount(total, 'singurul element', 'elemente')}${total === 1 ? '' : walls ? ', adică la toți' : ', adică la toate'}).`;
  return `Modelul nu spune care ${walls ? 'pereți' : 'elemente'} de pe ${where} sunt ${walls ? 'portanți' : 'portante'} (LoadBearing lipsește la ${silent} din ${total}). Completați proprietatea în programul în care a fost făcut modelul.`;
}

/** Why, in one or two plain sentences. `language` is `ro`; anything else is English. */
export const emptyDisciplineWhy = (why: EmptyDiscipline, language: string): string => (language === 'ro' ? romanian(why) : english(why));
