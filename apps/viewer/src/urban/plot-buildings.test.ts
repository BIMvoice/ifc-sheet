/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The urban indicators are per plot: every building on it counts. One file, a 500 m² site with two IfcBuildings, "Casa" (Parter at
 * Elevation 0, 100 m², and Etaj 1 at 3, 100 m²) and "Garaj" (Parter at 0, 30 m²). The project keeps each building's levels apart
 * ("Parter (Casa)" and "Parter (Garaj)", each with its plan), and the indicators were read off those levels: two storeys at ±0.00,
 * one of them taken for the ground floor, so POT read 20 % or 6 % instead of 26 %; three levels above ±0.00 instead of two for the
 * rural scope; and a choice saved by storey name, `cutExcluded.Parter`, found no storey of that name and was lost.
 */

import { beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { MeshData } from '@ifc-lite/geometry';
import { useViewerStore } from '@/store';
import { useProjectStore } from '@/project/project-store';
import { loadUrbanModel, urbanWasm } from '@/test/urban-fixture';
import { collectUrbanAreas } from './urban-models';
import { ruralScopeOf, urbanIndicators } from './indicators';

const SITE = `ISO-10303-21;
HEADER;
FILE_SCHEMA(('IFC4'));
ENDSEC;
DATA;
#1=IFCPROJECT('0YvctVUKr0kugbFTf53O9L',$,'Plot',$,$,$,$,(#20),#30);
#20=IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05,#21,$);
#21=IFCAXIS2PLACEMENT3D(#22,$,$);
#22=IFCCARTESIANPOINT((0.,0.,0.));
#30=IFCUNITASSIGNMENT((#31,#32));
#31=IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.);
#32=IFCSIUNIT(*,.AREAUNIT.,$,.SQUARE_METRE.);
#40=IFCSITE('0Si7eP1oT2wO3bU4iL5dIn',$,'Plot',$,$,$,$,$,.ELEMENT.,$,$,$,$,$);
#41=IFCBUILDING('0Ca5aB1uI2lD3iN4g5HoUs',$,'Casa',$,$,$,$,$,.ELEMENT.,$,$,$);
#42=IFCBUILDING('0Ga7aJ1bU2iL3dI4n5GgAr',$,'Garaj',$,$,$,$,$,.ELEMENT.,$,$,$);
#43=IFCBUILDINGSTOREY('0Pa1rT2eR3cA4sA5sT6oRe',$,'Parter',$,$,$,$,$,.ELEMENT.,0.);
#44=IFCBUILDINGSTOREY('0Et1aJ2cA3sA4sT5oR6eYy',$,'Etaj 1',$,$,$,$,$,.ELEMENT.,3.);
#45=IFCBUILDINGSTOREY('0Pa1rT2eR3gA4rA5jS6tOr',$,'Parter',$,$,$,$,$,.ELEMENT.,0.);
#50=IFCSLAB('0Sl1aB2pA3rT4eR5cA6sAa',$,'Casa ground slab',$,$,$,$,$,.FLOOR.);
#51=IFCSLAB('0Sl1aB2eT3aJ4cA5sA6eTa',$,'Casa first slab',$,$,$,$,$,.FLOOR.);
#52=IFCSLAB('0Sl1aB2pA3rT4eR5gA6rAj',$,'Garaj slab',$,$,$,$,$,.FLOOR.);
#60=IFCRELAGGREGATES('0Ag1gR2pR3oJ4eC5tS6iTe',$,$,$,#1,(#40));
#61=IFCRELAGGREGATES('0Ag1gR2sI3tE4bU5iL6dSs',$,$,$,#40,(#41,#42));
#62=IFCRELAGGREGATES('0Ag1gR2cA3sA4sT5oR6eYs',$,$,$,#41,(#43,#44));
#63=IFCRELAGGREGATES('0Ag1gR2gA3rA4jS5tO6rEy',$,$,$,#42,(#45));
#64=IFCRELCONTAINEDINSPATIALSTRUCTURE('0Co1nT2cA3sA4pA5rT6eRr',$,$,$,(#50),#43);
#65=IFCRELCONTAINEDINSPATIALSTRUCTURE('0Co1nT2cA3sA4eT5aJ6oNe',$,$,$,(#51),#44);
#66=IFCRELCONTAINEDINSPATIALSTRUCTURE('0Co1nT2gA3rA4pA5rT6eRr',$,$,$,(#52),#45);
ENDSEC;
END-ISO-10303-21;
`;

/** A slab over the plan rectangle [x0, x1] × [z0, z1] (render x, z), 0.2 m thick from `y`: its top and bottom faces, all a plan projection sees. */
function slab(expressId: number, x0: number, z0: number, x1: number, z1: number, y: number): MeshData {
  const plan = [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
  const positions = new Float32Array([y, y + 0.2].flatMap((h) => plan.flatMap(([x, z]) => [x, h, z])));
  return { expressId, ifcType: 'IfcSlab', positions, normals: new Float32Array(0), indices: new Uint32Array([0, 1, 2, 0, 2, 3, 4, 6, 5, 4, 7, 6]), color: [1, 1, 1, 1] };
}

/** Casa 10 × 10 m on both floors; the Garaj 5 × 6 m, 5 m east of it. */
const MESHES = [slab(50, 0, 0, 10, 10, 0), slab(51, 0, 0, 10, 10, 3), slab(52, 15, 0, 20, 6, 0)];
const near = (a: number | null, b: number, what: string) => assert.ok(a !== null && Math.abs(a - b) < 1e-3, `${what}: ${a} vs ${b}`);

describe('the urban indicators of a plot with two buildings', () => {
  beforeEach(() => useViewerStore.setState({ models: new Map(), mutationViews: new Map() }));

  it('count both ground floors in Ac and POT, one storey at ±0.00, and keep a choice saved by storey name', async (t) => {
    if (!urbanWasm(t)) return;
    await loadUrbanModel('plot', new TextEncoder().encode(SITE), MESHES);
    // The project keeps the two buildings' ground floors apart.
    assert.deepEqual(useProjectStore.getState().levels.map((l) => l.name).sort(), ['Etaj 1', 'Parter (Casa)', 'Parter (Garaj)']);
    const areas = collectUrbanAreas(() => undefined);
    const result = urbanIndicators({ ...areas, siteArea: 500 });
    assert.deepEqual(result.storeys.map((s) => s.name), ['Etaj 1', 'Parter']);
    near(result.ac, 130, 'Ac: both ground floors');
    near(result.pot, 26, 'POT');
    near(result.ad, 230, 'Ad');
    assert.equal(ruralScopeOf(result).levels, 2, 'two floors above ±0.00, not one per building');
    // A choice saved under the storeys' name before the levels were named with their buildings.
    const chosen = urbanIndicators({ ...areas, siteArea: 500, settings: { cutExcluded: { Parter: true } } });
    assert.equal(chosen.storeys.find((s) => s.name === 'Parter')?.inCut, false);
    near(chosen.adCut, 100, 'Ad for CUT without the ground floors');
  });
});
