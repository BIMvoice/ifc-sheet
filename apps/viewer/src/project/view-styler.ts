/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The web app's styler of a view (#34): the engine's one styler (`viewStyler`, `@bimvoice/ifcsheet`) with what only the app
 * knows plugged in — the project's graphic standard (its pen table), the view's phases (`phases.ts`), a linked model drawn
 * halftone (`model-styles.ts`, #96) and the elements' properties for a preset's property rules (read from the loaded models).
 *
 * The drafting view's canvas, the sheets' pens (`viewport-pens.ts`, hence the sheet's PDF and DXF) and the view's DXF all take
 * their styler from here, so the same view cannot style an item two ways. One styler per drawing and set of inputs, shared by
 * every component that draws it (`shared-memo.ts`): the inputs ARE the cache key, so a change of graphics, standard, model style
 * or (when the rules read properties) of the models or their properties makes a new styler, and with it new pens.
 */

import { elementProperties, presetRules, rulesReadProperties, viewStyler, type ViewStyler } from '@bimvoice/ifcsheet';
import type { Drawing2D, ElementData } from '@ifc-lite/drawing-2d';
import { extractPropertiesOnDemand } from '@ifc-lite/parser';
import { useViewerStore } from '@/store';
import { fromGlobalIdFromModels } from '@/store/globalId';
import { memoOn, sharedMemo } from '@/components/viewer/sheets/shared-memo';
import type { GraphicStandard } from '@/drafting/graphic-standard';
import { phaseStyle } from './phases';
import { modelOf } from './material-resolver';
import { ifcMaterialName } from './materials';
import { halftoneColor, type EntityStyleOf } from './model-styles';
import { renderIdGlobalId } from './element-guid';
import type { ResolvedViewGraphics } from './types';

type Properties = ElementData['properties'];

/** Each element's properties, read from its model once and merged by set name (`elementProperties`). */
function propertiesReader(): (entityId: number) => Properties {
  const { models, ifcDataStore } = useViewerStore.getState();
  const cache = new Map<number, Properties>();
  return (entityId) => {
    if (cache.has(entityId)) return cache.get(entityId);
    const ref = fromGlobalIdFromModels(models, entityId);
    const store = ref ? (ref.modelId === 'legacy' ? ifcDataStore : (models.get(ref.modelId)?.ifcDataStore ?? null)) : null;
    let value: Properties;
    try {
      value = ref && store ? elementProperties(extractPropertiesOnDemand(store, ref.expressId)) : undefined;
    } catch {
      value = undefined;
    }
    cache.set(entityId, value);
    return value;
  };
}

/** The IfcMaterial a cut band is, read from the loaded model its element belongs to: what a template's material rules match (#31). */
export function materialOf(entityId: number, materialId: number): string | null {
  const m = modelOf(entityId);
  return m ? ifcMaterialName(m.dataStore, m.view, materialId) : null;
}

const stylers = sharedMemo<ViewStyler>();
const NO_DRAWING = {};

/**
 * What a drawing's styler is held on: its lines, when it has them. A styler reads nothing of the drawing, which only says how
 * long to keep it, and a sheet draws a view through a copy of its drawing with other bounds (`{ ...drawing, bounds }`, made
 * again whenever the viewport is fitted or placed again). Held on the copy, each one had a styler of its own, and the merge of
 * the view's lines, kept per lines and styler (`mergedLines`), was done again for every copy of the same lines.
 */
const heldOn = (drawing: Drawing2D | object | null): object => {
  if (!drawing) return NO_DRAWING;
  const lines: unknown = 'lines' in drawing ? drawing.lines : undefined;
  return Array.isArray(lines) ? lines : drawing;
};

/**
 * The styler of a view's drawing with `graphics` (`resolveViewGraphics`'s), the project's `standard` and the models' draw styles:
 * the same one for the same inputs and the same lines.
 */
export function appViewStyler(graphics: ResolvedViewGraphics | undefined, drawing: Drawing2D | object | null, standard: GraphicStandard, styleOf?: EntityStyleOf): ViewStyler {
  // The models and their property edits only matter to a view whose rules read properties.
  const reads = rulesReadProperties(presetRules(graphics));
  // So do the material names a template's material rules match.
  const mapped = !!graphics?.styleRules?.some((r) => r.by === 'material');
  // A line the view draws in its own pen (#189) is known by its element's GlobalId, which the styler asks for only then.
  const restyled = Object.keys(graphics?.lineStyles ?? {}).length > 0;
  const s = useViewerStore.getState();
  const deps = [graphics, standard, styleOf, reads || mapped ? s.models : null, reads ? s.ifcDataStore : null, reads || mapped ? s.mutationVersion : null];
  return memoOn(stylers, heldOn(drawing), deps, () => viewStyler({
    graphics,
    pens: standard,
    ...(restyled ? { globalIdOf: renderIdGlobalId } : {}),
    phaseStyle: (phase) => phaseStyle(graphics, phase),
    ...(styleOf ? { ink: (colour: string, entityId: number | undefined) => (entityId !== undefined && styleOf(entityId) === 'halftone' ? halftoneColor(colour) : colour) } : {}),
    ...(reads ? { propertiesOf: propertiesReader() } : {}),
    ...(mapped ? { materialOf } : {}),
  }));
}
