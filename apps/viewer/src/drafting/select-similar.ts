/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * SELECTSIMILAR (#981): which drafted entities are "like" a chosen one. Pure: it reads entities and layers, nothing else, so the
 * command, the bar's button and a headless caller read the same rule.
 *
 * Like means the same KIND (a drafted line, polyline, circle or arc are all "lines"; a tag is not a text; the three dimension shapes
 * are all "dimensions") and, by default, the property that makes it that thing: a hatch its pattern, a tag its type, a text its
 * text style, a dimension its dimension style, a line its layer and line type. Two choices widen or narrow it: `property: false`
 * keeps only the kind; `layer` and `text` add the same layer, or the same words.
 */

import { isGeometry, type DraftEntity, type DraftLayer } from './types';
import { overrideKey } from './styles';

export interface SimilarOptions {
  /** The property that makes the kind (pattern, tag type, style, layer and line type) must match. Default on. */
  property: boolean;
  /** Also the same layer. */
  layer: boolean;
  /** Also the same words (text, leader note, dimension override, axis label). */
  text: boolean;
}

export const DEFAULT_SIMILAR: Readonly<SimilarOptions> = { property: true, layer: false, text: false };

/** The kind an entity is, for "same kind". */
export function similarKind(d: DraftEntity): string {
  const s = d.shape;
  if (isGeometry(s)) return 'line';
  if (typeof d.params.tagOf === 'string') return 'tag';
  if (typeof d.params.labelOf === 'string') return 'label';
  if (s.type === 'radial' || s.type === 'angular') return 'dimension';
  return s.type;
}

const str = (v: unknown): string => (typeof v === 'string' ? v : '');

/** What makes the entity that kind: the value "same property" compares. */
export function similarProperty(d: DraftEntity, layers: readonly DraftLayer[]): string {
  const s = d.shape;
  const p = d.params;
  if (isGeometry(s)) {
    const own = str(p[overrideKey('lineType')]);
    const lineType = own || layers.find((l) => l.id === d.layerId)?.lineType || 'continuous';
    return `${d.layerId}|${lineType}`;
  }
  if (s.type === 'hatch') return `${s.pattern}${s.opaque ? '|fill' : ''}`;
  const kind = similarKind(d);
  if (kind === 'tag' || kind === 'label') return str(p.atype) || str(p.tagField);
  if (kind === 'dimension') return str(p.dimStyle) || 'standard';
  if (s.type === 'symbol') return s.symbolId;
  if (s.type === 'axis') return s.lineType;
  if (s.type === 'text' || s.type === 'leader') return str(p.textStyle) || 'standard';
  return '';
}

/** The words an entity shows, or null for one without any. */
export function similarText(d: DraftEntity): string | null {
  const s = d.shape;
  if (s.type === 'text' || s.type === 'leader') return s.text;
  if (s.type === 'dimension') return s.text ?? '';
  if (s.type === 'axis') return s.label;
  return null;
}

function like(source: DraftEntity, other: DraftEntity, layers: readonly DraftLayer[], opts: SimilarOptions): boolean {
  if (similarKind(source) !== similarKind(other)) return false;
  if (opts.property && similarProperty(source, layers) !== similarProperty(other, layers)) return false;
  if (opts.layer && source.layerId !== other.layerId) return false;
  if (opts.text) {
    const words = similarText(source);
    if (words !== null && words !== similarText(other)) return false;
  }
  return true;
}

/** The entities of `pool` like any of `sources` (the sources themselves, when they are in the pool), in the pool's order. */
export function similarTo(sources: readonly DraftEntity[], pool: readonly DraftEntity[], layers: readonly DraftLayer[], opts: SimilarOptions = DEFAULT_SIMILAR): DraftEntity[] {
  return pool.filter((d) => sources.some((s) => like(s, d, layers, opts)));
}

/** The entities a select may take: on a visible, unlocked layer (what a click can pick). */
export function selectablePool(drafts: readonly DraftEntity[], layers: readonly DraftLayer[]): DraftEntity[] {
  const usable = new Set(layers.filter((l) => l.visible && !l.locked).map((l) => l.id));
  return drafts.filter((d) => usable.has(d.layerId));
}
