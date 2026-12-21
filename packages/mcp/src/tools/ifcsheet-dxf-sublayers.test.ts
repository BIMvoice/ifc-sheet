/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * `ifcsheet_export_dxf` with layers "element" puts each kind of proxy on its own sublayer of X-ELEM, as `ifcsheet build --dxf
 * --dxf-layers element` does, on the engine's fixture of proxies (`packages/ifcsheet/src/__fixtures__/proxy-layers.ifc`: two chairs of
 * one type, a desk and a lamp by ObjectType, a planter and a shelf by Name, one proxy that says nothing). The tool hands the engine the
 * whole of what a DXF by element needs (`dxfSheetOptionsOf`), the sublayers included; by pen there is no such layer.
 */

import { existsSync } from 'node:fs';
import { mkdtemp, readdir, readFile, realpath, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { PassThrough } from 'node:stream';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PROTOCOL_VERSION } from '../protocol/index.js';
import { createMCPServer } from '../index.js';
import { StdioTransport } from '../transport/stdio.js';

const FIXTURE = fileURLToPath(new URL('../../../ifcsheet/src/__fixtures__/proxy-layers.ifc', import.meta.url));
const WASM = fileURLToPath(new URL('../../../wasm/pkg/ifc-lite_bg.wasm', import.meta.url));
const missing = !existsSync(WASM) ? 'wasm bundle not built: run `pnpm build:wasm:fetch`' : null;
if (missing) console.warn(`[mcp] skipping the DXF sublayer test: ${missing}`);

type Reply = { result?: { isError?: boolean; structuredContent?: Record<string, unknown>; content?: { text: string }[] } };

/** The layers the entities of a DXF are on: every group 8 of its ENTITIES section. */
function entityLayers(dxf: string): Set<string> {
  const lines = dxf.split(/\r?\n/).map((l) => l.trim());
  const out = new Set<string>();
  let inEntities = false;
  for (let i = 0; i + 1 < lines.length; i += 2) {
    if (lines[i] === '2' && lines[i - 1] === 'SECTION') inEntities = lines[i + 1] === 'ENTITIES';
    else if (inEntities && lines[i] === '8') out.add(lines[i + 1]);
  }
  return out;
}

const SUBLAYERS = ['X-ELEM-CHAIR', 'X-ELEM-DESK', 'X-ELEM-LAMP', 'X-ELEM-PLANTER', 'X-ELEM-SHELF_A_B_60_40_OAK'];

describe.skipIf(missing !== null)('ifcsheet_export_dxf by element, on a model of proxies', () => {
  let tmp: string;
  let stdin: PassThrough;
  let transport: StdioTransport;
  let nextId = 1;
  let documentId: string;
  const waiting = new Map<number, (r: Reply) => void>();
  const call = (method: string, params?: unknown): Promise<Reply> => {
    const id = nextId++;
    return new Promise((resolve) => {
      waiting.set(id, resolve);
      stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n');
    });
  };
  const ok = async (name: string, args: Record<string, unknown>) => {
    const r = (await call('tools/call', { name, arguments: args })).result!;
    expect(r.isError, `${name}: ${JSON.stringify(r.content)}`).toBeFalsy();
    return r.structuredContent as Record<string, unknown>;
  };
  /** The layers the entities of every file `ifcsheet_export_dxf` writes with `args` are on. */
  const exported = async (directory: string, args: Record<string, unknown>): Promise<Set<string>> => {
    await ok('ifcsheet_export_dxf', { document_id: documentId, directory: join(tmp, directory), ...args });
    const files = (await readdir(join(tmp, directory))).filter((f) => f.endsWith('.dxf'));
    expect(files.length).toBeGreaterThan(0);
    const layers = new Set<string>();
    for (const f of files) for (const l of entityLayers(await readFile(join(tmp, directory, f), 'latin1'))) layers.add(l);
    return layers;
  };

  beforeAll(async () => {
    tmp = await realpath(await mkdtemp(join(tmpdir(), 'ifcsheet-mcp-dxf-sublayers-')));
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
    await transport.connect(createMCPServer({ version: '0.0.0-test', config: { allowedPaths: [dirname(FIXTURE), tmp] } }));
    await call('initialize', { protocolVersion: PROTOCOL_VERSION, capabilities: {}, clientInfo: { name: 'ifcsheet-dxf-sublayers-test', version: '0' } });
    const modelId = (await ok('ifcsheet_open_model', { file_path: FIXTURE })).model_id as string;
    documentId = (await ok('ifcsheet_generate_set', { model_id: modelId })).document_id as string;
  }, 300_000);

  afterAll(async () => {
    transport?.close();
    if (tmp) await rm(tmp, { recursive: true, force: true });
  });

  it('each kind of proxy is on its own sublayer of X-ELEM, in paper and in model units; the one with no name is on X-ELEM', async () => {
    for (const units of ['paper', 'model']) {
      const proxies = [...await exported(`element-${units}`, { layers: 'element', units })].filter((l) => l.startsWith('X-ELEM'));
      for (const name of [...SUBLAYERS, 'X-ELEM']) expect(proxies, `${units}: ${name}`).toContain(name);
      // Nothing else: a sublayer, the plain layer, or the -HIDD twin of one of them.
      const allowed = new Set([...SUBLAYERS, 'X-ELEM'].flatMap((l) => [l, `${l}-HIDD`]));
      expect(proxies.filter((l) => !allowed.has(l)), units).toEqual([]);
    }
  }, 300_000);

  it('by pen there is no proxy layer', async () => {
    const layers = await exported('pen', {});
    expect([...layers].filter((l) => l.startsWith('X-ELEM'))).toEqual([]);
    expect(layers.has('CUT')).toBe(true);
  }, 300_000);
});
