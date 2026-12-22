/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/** The set tools refuse a model with geometry and no building storeys for its storeys, in the words `ifcsheet build` uses. */

import { existsSync } from 'node:fs';
import { mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PassThrough } from 'node:stream';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PROTOCOL_VERSION } from '../protocol/index.js';
import { createMCPServer } from '../index.js';
import { StdioTransport } from '../transport/stdio.js';

const WASM = fileURLToPath(new URL('../../../wasm/pkg/ifc-lite_bg.wasm', import.meta.url));
const missing = !existsSync(WASM);
if (missing) console.warn('[mcp] skipping the no-storeys tool test: wasm bundle not built: run `pnpm build:wasm:fetch`');

/** A 2 x 1 x 1 m proxy contained directly in the site: the model of the engine's `cli-no-storeys.test.ts`. */
const NO_STOREYS_IFC = `ISO-10303-21;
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
#50=IFCCARTESIANPOINT((0.,0.));
#51=IFCAXIS2PLACEMENT2D(#50,$);
#52=IFCRECTANGLEPROFILEDEF(.AREA.,$,#51,2.,1.);
#53=IFCDIRECTION((0.,0.,1.));
#54=IFCEXTRUDEDAREASOLID(#52,#8,#53,1.);
#55=IFCSHAPEREPRESENTATION(#9,'Body','SweptSolid',(#54));
#56=IFCPRODUCTDEFINITIONSHAPE($,$,(#55));
#57=IFCBUILDINGELEMENTPROXY('0proxy0000000000000000',$,'Box',$,$,#20,#56,$,$);
#58=IFCRELCONTAINEDINSPATIALSTRUCTURE('0rel400000000000000000',$,$,$,(#57),#21);
ENDSEC;
END-ISO-10303-21;
`;

const REASON = "has no building storeys: IfcSheet lays a drawing set out on a building's storeys, and this model's one element with geometry is not in one (IfcBuildingElementProxy).";

type Reply = { result?: { isError?: boolean; structuredContent?: { message?: string; model_id?: string }; content?: { text: string }[] }; error?: unknown };

describe.skipIf(missing)('ifcsheet_* tools on a model with no building storeys', () => {
  let tmp: string;
  let stdin: PassThrough;
  let transport: StdioTransport;
  let modelId: string;
  let nextId = 1;
  const waiting = new Map<number, (r: Reply) => void>();

  const call = (method: string, params?: unknown): Promise<Reply> => {
    const id = nextId++;
    return new Promise((resolve) => {
      waiting.set(id, resolve);
      stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n');
    });
  };
  const tool = async (name: string, args: Record<string, unknown>) => (await call('tools/call', { name, arguments: args })).result!;
  const reasonOf = async (name: string, args: Record<string, unknown>): Promise<string> => {
    const r = await tool(name, args);
    expect(r.isError, `${name} should be refused`).toBe(true);
    return `${r.structuredContent?.message ?? r.content?.[0]?.text ?? ''}`;
  };

  beforeAll(async () => {
    tmp = await realpath(await mkdtemp(join(tmpdir(), 'ifcsheet-mcp-nostoreys-')));
    const file = join(tmp, 'no-storeys.ifc');
    await writeFile(file, NO_STOREYS_IFC);
    stdin = new PassThrough();
    const stdout = new PassThrough();
    let buffer = '';
    stdout.setEncoding('utf8');
    stdout.on('data', (chunk: string) => {
      buffer += chunk;
      for (let nl = buffer.indexOf('\n'); nl !== -1; nl = buffer.indexOf('\n')) {
        const msg = JSON.parse(buffer.slice(0, nl)) as Reply & { id: number };
        buffer = buffer.slice(nl + 1);
        waiting.get(msg.id)?.(msg);
        waiting.delete(msg.id);
      }
    });
    transport = new StdioTransport({ stdin, stdout, stderr: new PassThrough() });
    await transport.connect(createMCPServer({ version: '0.0.0-test', config: { allowedPaths: [tmp] } }));
    await call('initialize', { protocolVersion: PROTOCOL_VERSION, capabilities: {}, clientInfo: { name: 'ifcsheet-test', version: '0' } });
    const opened = await tool('ifcsheet_open_model', { file_path: file });
    expect(opened.isError, JSON.stringify(opened.content)).toBeFalsy();
    modelId = opened.structuredContent?.model_id ?? '';
  }, 120_000);

  afterAll(async () => {
    transport?.close();
    if (tmp) await rm(tmp, { recursive: true, force: true });
  });

  it('ifcsheet_generate_set says it has no storeys', async () => {
    expect(await reasonOf('ifcsheet_generate_set', { model_id: modelId })).toContain(`Model '${modelId}' ${REASON}`);
  });

  it('ifcsheet_load_project says it has no storeys, not no geometry', async () => {
    expect(await reasonOf('ifcsheet_load_project', { model_id: modelId, project_json: '{}' })).toContain(`Model '${modelId}' ${REASON}`);
  });
});
