/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * What updating a template would change (#987): the two templates, part by part, by the name of each thing in it. Pure;
 * the words are the panel's (`components/viewer/wall/MyTemplate.tsx`).
 */

import type { SetTemplate } from '@bimvoice/ifcsheet';
import { CATALOGUE_KINDS, type CatalogueKind } from '@/catalogue/catalogue-file';
import { parsePat } from '@/drafting/hatch/pattern';

export type TemplatePart = 'sheets' | 'schedules' | 'annotations' | 'numbering' | 'titleBlock' | 'tagFields' | 'graphicStandard' | 'settings' | 'drafting' | `kind.${CatalogueKind}`;

export interface TemplateChange {
  part: TemplatePart;
  added: string[];
  removed: string[];
  changed: string[];
}

/** The same thing whatever its id and the order of its keys. */
function canonical(value: unknown): string {
  return JSON.stringify(value, (key, v: unknown) => {
    if (key === 'id' || key === 'createdAt') return undefined;
    return v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => a.localeCompare(b))) : v;
  }) ?? '';
}

type Things = Map<string, string>;

/** Each thing by its name; a name used twice (three plan sheets called the same) is told apart by its place. */
function byName(list: unknown): Things {
  const out: Things = new Map();
  if (!Array.isArray(list)) return out;
  for (const item of list as unknown[]) {
    const o = (typeof item === 'object' && item !== null ? item : {}) as { name?: unknown; code?: unknown; system?: { name?: unknown }; id?: unknown };
    const name = String(o.name ?? o.code ?? o.system?.name ?? o.id ?? '-');
    let key = name;
    for (let n = 2; out.has(key); n++) key = `${name} (${n})`;
    out.set(key, canonical(item));
  }
  return out;
}

const byKey = (o: unknown): Things => new Map(Object.entries((o ?? {}) as Record<string, unknown>).filter(([, v]) => v !== undefined).map(([k, v]) => [k, canonical(v)]));

function partsOf(t: SetTemplate): Map<TemplatePart, Things> {
  const carried = t.carried ?? {};
  const library = (carried.library ?? {}) as Record<string, unknown>;
  const out = new Map<TemplatePart, Things>([
    ['sheets', byName(t.sheets)], ['schedules', byName(t.schedules)], ['annotations', byKey(t.annotations)], ['numbering', byKey(t.numbering)],
    ['titleBlock', byKey({ titleBlockTemplate: carried.titleBlockTemplate, titleBlockParams: carried.titleBlockParams })],
    ['tagFields', byKey(carried.tagFields)], ['graphicStandard', byKey({ graphicStandard: library.graphicStandard })],
    ['settings', byKey(carried.settings)], ['drafting', byKey(carried.drafting)],
  ]);
  for (const k of CATALOGUE_KINDS) {
    const v = library[k];
    if (k === 'hatchPatterns') out.set('kind.hatchPatterns', byName(typeof v === 'string' ? parsePat(v).patterns : []));
    else out.set(`kind.${k}`, byName(k === 'layers' ? [...((v as unknown[] | undefined) ?? []), ...((library.layerGroups as unknown[] | undefined) ?? [])] : v));
  }
  return out;
}

/** Each part of the template that would be different, with the names of what is added, taken away and changed. */
export function templateChanges(old: SetTemplate, next: SetTemplate): TemplateChange[] {
  const [a, b] = [partsOf(old), partsOf(next)];
  return [...b].flatMap(([part, now]): TemplateChange[] => {
    const was = a.get(part) ?? new Map<string, string>();
    const change = { part, added: [...now.keys()].filter((k) => !was.has(k)), removed: [...was.keys()].filter((k) => !now.has(k)), changed: [...now.keys()].filter((k) => was.has(k) && was.get(k) !== now.get(k)) };
    return change.added.length + change.removed.length + change.changed.length > 0 ? [change] : [];
  });
}
