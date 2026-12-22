/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The CAD layer standard: a table of rules that say which CAD layer (name,
 * colour, pen, line type) a drawn thing goes on when a drawing is written
 * as DXF — and, later, DWG (#52). Pure: no store, no DOM, so any writer
 * calls `resolveCadLayer` the same way.
 *
 * A rule matches when every criterion it sets matches the thing:
 * - `source`: the drawing's own layer tag (`CUT`, `SEEN`, `HIDDEN`, `HATCH`,
 *   or the name of a drafting layer);
 * - `kind`: what a drafted annotation is (`dimension`, `text`, `hatch`);
 * - `ifcClasses`: the element's IFC class, any of the list;
 * - `material`: the element's IfcMaterial name.
 * Two more narrow a rule and are no criterion alone (the element-layer preset sets them, `dxf-unowned-layers.ts`):
 * - `pen`: the layer tag is a pen's of the drawing itself, not a drafting layer's name or a DXF underlay's layer;
 * - `noElement`: the thing carries no IFC class.
 *
 * Order: the table's own order, top to bottom, is the precedence; the first
 * rule that matches wins, whatever its criterion. A material rule meant to
 * override a class rule goes above it. Nothing matching (or an empty table)
 * means the fixed layer the drawing code names, exactly as before.
 */

import type { LineType } from './draft-look.js';

export type CadKind = 'dimension' | 'text' | 'hatch';
export const CAD_KINDS: readonly CadKind[] = ['dimension', 'text', 'hatch'];

export interface CadLayerRule {
  id: string;
  source?: string;
  kind?: CadKind;
  /** IFC class names (`IfcWall`), compared case-insensitively. */
  ifcClasses?: string[];
  material?: string;
  /** The element's `IsExternal` property: true for external, false for internal (a wall's AIA layer, #831). Not stored in project files; the element-layer preset sets it. */
  external?: boolean;
  /** Whether the element is a curtain wall panel (`curtainPanelIdsOf`): a plate goes on A-GLAZ-CURT only then. Not stored in project files; the element-layer preset sets it. */
  curtainPanel?: boolean;
  /**
   * The part of `layer` a subject's sublayer goes after (`CadSubject.sublayer`): with `X-ELEM`, a chair is on `X-ELEM-CHAIR` and its hidden
   * lines, whose rule names `X-ELEM-HIDD`, on `X-ELEM-CHAIR-HIDD`. A subject with no sublayer is on `layer` as it is. Not stored in project
   * files; the element-layer preset sets it on its generic layer.
   */
  sublayerBase?: string;
  /**
   * True: only a pen of the drawing itself (`penTags`: the frame, a view title, the grid, a hatch), never a drafting layer a person named
   * or a layer of a DXF underlay, whose name may be the same word in any case ("Grid", "frame", "HATCH"). Not stored in project files;
   * the element-layer preset sets it on its rows by pen tag.
   */
  pen?: boolean;
  /** True: only what carries no IFC class at all, so an element whose class has no row keeps its pen's layer. Not stored in project files; the element-layer preset sets it. */
  noElement?: boolean;
  /** The CAD layer name (stored as typed; the DXF writer folds it, see `cadLayerName`). */
  layer: string;
  /** True colour, `#rrggbb`; the ACI index is derived from it. Absent: the drawing's own. */
  color?: string;
  /** Pen, paper millimetres. Absent: the drawing's own. */
  lineWeight?: number;
  lineType?: LineType;
}

/** What a writer knows about a thing it is about to put on a layer. */
export interface CadSubject {
  source: string;
  kind?: string;
  ifcClass?: string;
  material?: string;
  /** The element's `IsExternal` property; absent when it has none. */
  external?: boolean;
  /** True for a curtain wall panel (`curtainPanelIdsOf`); absent otherwise. */
  curtainPanel?: boolean;
  /** What a generic element is, as one field of a layer name (`elementSublayersOf`); only a rule with `sublayerBase` reads it. */
  sublayer?: string;
  /** True when `source` is a pen's tag of the drawing itself (`penTags`); absent for a drafting layer's name and a DXF underlay's layer. */
  pen?: boolean;
}

export interface CadLayerChoice {
  name: string;
  color?: string;
  lineWeight?: number;
  lineType?: LineType;
  rule: CadLayerRule;
}

const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, ' ');

/** A rule with no criterion would swallow everything: it never matches. */
const hasCriterion = (r: CadLayerRule) => !!(r.source?.trim() || r.kind || r.ifcClasses?.length || r.material?.trim() || r.external !== undefined || r.curtainPanel !== undefined);

function matches(r: CadLayerRule, s: CadSubject): boolean {
  if (!hasCriterion(r)) return false;
  if (r.source?.trim() && norm(r.source) !== norm(s.source)) return false;
  if (r.pen && !s.pen) return false;
  if (r.noElement && s.ifcClass) return false;
  if (r.kind && r.kind !== s.kind) return false;
  if (r.ifcClasses?.length && !(s.ifcClass && r.ifcClasses.some((c) => c.trim().toUpperCase() === s.ifcClass?.toUpperCase()))) return false;
  if (r.external !== undefined && r.external !== s.external) return false;
  if (r.curtainPanel !== undefined && r.curtainPanel !== (s.curtainPanel ?? false)) return false;
  if (r.material?.trim() && !(s.material && norm(r.material) === norm(s.material))) return false;
  return true;
}

/** The first rule in table order matching `subject`, or null (the fixed layer stands). */
export function matchCadRule(rules: readonly CadLayerRule[], subject: CadSubject): CadLayerRule | null {
  return rules.find((r) => matches(r, subject)) ?? null;
}

/** The layer a thing goes on under `rules`, or null when no rule says. */
export function resolveCadLayer(rules: readonly CadLayerRule[], subject: CadSubject): CadLayerChoice | null {
  const rule = matchCadRule(rules, subject);
  if (!rule) return null;
  const base = rule.sublayerBase;
  const name = cadLayerName(base && subject.sublayer && rule.layer.startsWith(base) ? `${base}-${subject.sublayer}${rule.layer.slice(base.length)}` : rule.layer);
  if (!name) return null;
  return {
    name, rule,
    ...(rule.color ? { color: rule.color } : {}),
    ...(rule.lineWeight !== undefined ? { lineWeight: rule.lineWeight } : {}),
    ...(rule.lineType ? { lineType: rule.lineType } : {}),
  };
}

const ILLEGAL = /[<>/\\":;?*|=`,]/g;

/**
 * A layer name as the CAD file carries it: ASCII only. DXF R2000 text is
 * code-page dependent (this writer declares windows-1252, which has no ș ț ă),
 * and a name that does not survive the code page becomes `?`, which CAD
 * refuses in a layer name. So diacritics are folded to their base letter
 * (`ș`→`s`, `ț`→`t`, `ă`→`a`, `é`→`e`), anything else outside printable ASCII
 * becomes `_`, and the characters CAD forbids in layer names become `_`.
 * Deterministic: the same name always gives the same bytes. Two names that
 * differ only in diacritics land on one layer. Empty when nothing is left.
 */
export function cadLayerName(raw: string): string {
  const folded = raw.normalize('NFD').replace(/\p{M}+/gu, '');
  return folded.replace(/[^\x20-\x7e]/g, '_').replace(ILLEGAL, '_').replace(/\s+/g, ' ').trim().slice(0, 255);
}
