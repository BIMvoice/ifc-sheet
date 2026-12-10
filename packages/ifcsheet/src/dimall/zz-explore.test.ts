import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { it } from 'vitest';
import { generateDefaultSet } from '../default-set.js';
import { generateViewDrawings, openModel } from '../headless.js';
import { planParts } from './parts.js';
const FZK = fileURLToPath(new URL('../../../../apps/viewer/src/test/__fixtures__/AC20-FZK-Haus.ifc', import.meta.url));
it('x', async () => {
  const model = await openModel(new Uint8Array(readFileSync(FZK)));
  const set = generateDefaultSet(model, { now: 0 })!;
  console.log(JSON.stringify(set.levels.map((l) => [l.name, l.elevation])));
  const els = set.document.views.filter((v) => v.kind === 'elevation');
  const dr = await generateViewDrawings(els, model.buildingMeshes, set.levels, model.extent!);
  for (const v of els) {
    const d = dr.get(v.id)!;
    const parts = planParts(d, model.buildingMeshes, { detail: true });
    console.log(v.name, JSON.stringify(parts.map((p) => [p.id, p.kind, p.rings[0].map((q) => [+q.x.toFixed(2), +q.y.toFixed(2)]).slice(0,3)])));
  }
}, 300000);
