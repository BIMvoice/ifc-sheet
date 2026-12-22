/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/** A model with geometry and no building storeys is refused for its storeys, not for having no geometry. */

import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';
import { EXIT, run } from './cli.js';
import { drawingSetFromIfc } from './drawing-set-from-ifc.js';

const WASM = fileURLToPath(new URL('../../wasm/pkg/ifc-lite_bg.wasm', import.meta.url));
const missing = !existsSync(WASM);
if (missing) console.warn('[ifcsheet] skipping the no-storeys test: wasm bundle not built: run `pnpm build:wasm:fetch`');

const dir = mkdtempSync(join(tmpdir(), 'ifcsheet-nostoreys-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

const step = (data: string[]): string => `ISO-10303-21;
HEADER;
FILE_DESCRIPTION((''),'2;1');
FILE_NAME('t.ifc','2026-01-01T00:00:00',(''),(''),'','','');
FILE_SCHEMA(('IFC4'));
ENDSEC;
DATA;
#1=IFCPROJECT('0proj00000000000000000',$,'P',$,$,$,$,(#9),#12);
#7=IFCCARTESIANPOINT((0.,0.,0.));
#8=IFCAXIS2PLACEMENT3D(#7,$,$);
#9=IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05,#8,$);
#12=IFCUNITASSIGNMENT((#13));
#13=IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.);
#20=IFCLOCALPLACEMENT($,#8);
#21=IFCSITE('0site00000000000000000',$,'Site',$,$,#20,$,$,.ELEMENT.,$,$,$,$,$);
#23=IFCRELAGGREGATES('0rel100000000000000000',$,$,$,#1,(#21));
${data.join('\n')}
ENDSEC;
END-ISO-10303-21;
`;

/** A 2 x 1 x 1 m proxy contained directly in the site. */
const PROXY_IN_SITE = [
  '#50=IFCCARTESIANPOINT((0.,0.));',
  '#51=IFCAXIS2PLACEMENT2D(#50,$);',
  '#52=IFCRECTANGLEPROFILEDEF(.AREA.,$,#51,2.,1.);',
  '#53=IFCDIRECTION((0.,0.,1.));',
  '#54=IFCEXTRUDEDAREASOLID(#52,#8,#53,1.);',
  "#55=IFCSHAPEREPRESENTATION(#9,'Body','SweptSolid',(#54));",
  '#56=IFCPRODUCTDEFINITIONSHAPE($,$,(#55));',
  "#57=IFCBUILDINGELEMENTPROXY('0proxy0000000000000000',$,'Box',$,$,#20,#56,$,$);",
  "#58=IFCRELCONTAINEDINSPATIALSTRUCTURE('0rel400000000000000000',$,$,$,(#57),#21);",
];
const STOREY = [
  "#22=IFCBUILDING('0bldg00000000000000000',$,'Building',$,$,#20,$,$,.ELEMENT.,$,$,$);",
  "#24=IFCRELAGGREGATES('0rel200000000000000000',$,$,$,#21,(#22));",
  "#35=IFCBUILDINGSTOREY('0storey000000000000000',$,'Level 1',$,$,#20,$,$,.ELEMENT.,0.);",
  "#36=IFCRELAGGREGATES('0rel300000000000000000',$,$,$,#22,(#35));",
];

const NO_STOREYS = "has no building storeys: IfcSheet lays a drawing set out on a building's storeys, and this model's one element with geometry is not in one (IfcBuildingElementProxy).";
const CASES: [name: string, data: string[], reason: string][] = [
  ['no-storeys', PROXY_IN_SITE, NO_STOREYS],
  ['no-geometry', STOREY, 'has no geometry to lay a drawing set out on.'],
  ['empty-storey', [...STOREY, ...PROXY_IN_SITE], 'has nothing in its storeys to lay a drawing set out on.'],
];

describe.skipIf(missing)('a model that cannot be drawn is told why: no storeys, not no geometry', () => {
  for (const [name, data, reason] of CASES) {
    for (const command of ['build', 'check-drawings']) {
      it(`${command}: ${name} (no storeys, not no geometry)`, async () => {
        const file = join(dir, `${name}.ifc`);
        writeFileSync(file, step(data));
        let err = '';
        const code = await run([command, file, ...(command === 'build' ? ['--out', join(dir, 'o.pdf')] : [])], { stdout: () => undefined, stderr: (text) => void (err += text) });
        expect(err).toContain(`ifcsheet: ${file} ${reason}\n`);
        expect(code).toBe(EXIT.failed);
      }, 120_000);
    }
  }

  it('check: says no storeys and no set, not no geometry', async () => {
    const file = join(dir, 'check-no-storeys.ifc');
    writeFileSync(file, step(PROXY_IN_SITE));
    let out = '';
    await run(['check', file, '--json', '--locale', 'en'], { stdout: (text) => void (out += text), stderr: () => undefined });
    const { findings } = JSON.parse(out) as { findings: { kind: string; effect: string }[] };
    expect(findings.map((f) => f.kind)).not.toContain('noGeometry');
    expect(findings.find((f) => f.kind === 'noStoreys')?.effect).toContain('No drawing set can be laid out');
  }, 120_000);

  it('drawingSetFromIfc refuses with the same reason (no storeys, not no geometry)', async () => {
    await expect(drawingSetFromIfc(new TextEncoder().encode(step(PROXY_IN_SITE)))).rejects.toThrow(`The model ${NO_STOREYS}`);
  }, 120_000);
});
