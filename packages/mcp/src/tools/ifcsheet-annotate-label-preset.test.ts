/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * `ifcsheet_annotate` with `label_preset` (#1076), over the stdio transport on AC20-FZK-Haus: a label preset the loaded project saved
 * labels the elements its conditions match on every plan, as the app's LABELALL with a preset and `ifcsheet build --label-preset` do.
 * The project is the generated set saved and loaded back with one label type and five presets added.
 */

import { existsSync } from 'node:fs';
import { mkdtemp, readFile, realpath, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { PassThrough } from 'node:stream';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PROTOCOL_VERSION } from '../protocol/index.js';
import { createMCPServer } from '../index.js';
import { StdioTransport } from '../transport/stdio.js';

const FZK = fileURLToPath(new URL('../../../../apps/viewer/src/test/__fixtures__/AC20-FZK-Haus.ifc', import.meta.url));
const WASM = fileURLToPath(new URL('../../../wasm/pkg/ifc-lite_bg.wasm', import.meta.url));
const missing = !existsSync(FZK) ? 'AC20-FZK-Haus.ifc not found' : !existsSync(WASM) ? 'wasm bundle not built: run `pnpm build:wasm:fetch`' : null;
if (missing) console.warn(`[mcp] skipping the ifcsheet_annotate label_preset tests: ${missing}`);

/** One label type, `Element mark`, and the presets: the walls, the walls and windows (a wildcard), the walls of this model and of another, and one naming a type the project lacks. */
const LABELS = {
  annotationTypes: [{ id: 'at-mark', name: 'Element mark', tool: 'label', label: { template: 'P:{Name}', missing: 'question' } }],
  labelPresets: [
    { id: 'p1', name: 'Exact', groups: [{ labelType: 'Element mark', filters: [{ by: 'class', value: 'IfcWall' }] }] },
    { id: 'p2', name: 'Wild', groups: [{ labelType: 'Element mark', filters: [{ by: 'class', value: 'IfcW*' }] }] },
    { id: 'p3', name: 'Haus walls', groups: [{ labelType: 'Element mark', filters: [{ by: 'class', value: 'IfcWall' }, { by: 'model', value: 'AC20-FZK-*' }] }] },
    { id: 'p4', name: 'Other model', groups: [{ labelType: 'Element mark', filters: [{ by: 'class', value: 'IfcWall' }, { by: 'model', value: 'ARK' }] }] },
    { id: 'p5', name: 'Ghost', groups: [{ labelType: 'No such type', filters: [{ by: 'class', value: 'IfcWall' }] }] },
  ],
};

/** What a tool replies: `Content` is what the test reads of it. */
interface Content { document_id: string; model_id: string; message?: string; details?: unknown; added: number; views: { kind: string }[]; label_preset: { name: string; labels_placed: number; label_types_missing: string[] } }
type Reply = { result?: { isError?: boolean; structuredContent?: Content; content?: { text: string }[] }; error?: unknown };

describe.skipIf(missing !== null)('ifcsheet_annotate label_preset over stdio on AC20-FZK-Haus (#1076)', () => {
  let tmp: string;
  let stdin: PassThrough;
  let transport: StdioTransport;
  let nextId = 1;
  let modelId: string;
  const waiting = new Map<number, (r: Reply) => void>();

  const call = (method: string, params?: unknown): Promise<Reply> => {
    const id = nextId++;
    return new Promise((resolve) => {
      waiting.set(id, resolve);
      stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n');
    });
  };
  const tool = async (name: string, args: Record<string, unknown>) => (await call('tools/call', { name, arguments: args })).result!;
  /** A tool call that must succeed. */
  const ok = async (name: string, args: Record<string, unknown>): Promise<Content> => {
    const r = await tool(name, args);
    expect(r.isError, `${name}: ${JSON.stringify(r.content)}`).toBeFalsy();
    expect(r.structuredContent).toBeDefined();
    return r.structuredContent as Content;
  };
  /** A tool call that must be refused, with `message` in the reason. */
  const refused = async (name: string, args: Record<string, unknown>, message: string | RegExp) => {
    const r = await tool(name, args);
    expect(r.isError, `${name} ${JSON.stringify(args)} should be refused`).toBe(true);
    const reason = `${r.structuredContent?.message ?? r.content?.[0]?.text ?? ''} ${JSON.stringify(r.structuredContent?.details ?? {})}`;
    expect(reason).toMatch(message instanceof RegExp ? message : new RegExp(message.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
    return r.structuredContent;
  };

  beforeAll(async () => {
    tmp = await realpath(await mkdtemp(join(tmpdir(), 'ifcsheet-mcp-label-preset-')));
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
    await transport.connect(createMCPServer({ version: '0.0.0-test', config: { allowedPaths: [dirname(FZK), tmp] } }));
    await call('initialize', { protocolVersion: PROTOCOL_VERSION, capabilities: {}, clientInfo: { name: 'ifcsheet-label-preset-test', version: '0' } });
    modelId = (await ok('ifcsheet_open_model', { file_path: FZK })).model_id;
  }, 120_000);

  afterAll(async () => {
    transport?.close();
    if (tmp) await rm(tmp, { recursive: true, force: true });
  });

  /** A fresh set loaded from a project that holds `LABELS`. */
  let saved = 0;
  const project = async (): Promise<string> => {
    const document_id = (await ok('ifcsheet_generate_set', { model_id: modelId })).document_id;
    const file = join(tmp, `set-${saved++}.ifclite-project.json`);
    await ok('ifcsheet_save_project', { document_id, file_path: file });
    const json = { ...JSON.parse(await readFile(file, 'utf8')), ...LABELS };
    return (await ok('ifcsheet_load_project', { model_id: modelId, project_json: JSON.stringify(json) })).document_id;
  };
  const labelsOf = async (name: string, extra: Record<string, unknown> = {}) => ok('ifcsheet_annotate', { document_id: await project(), label_preset: name, ...extra });

  it('alone, a preset labels the walls on the plans and nothing else, and a second call adds none', async () => {
    const document_id = await project();
    const first = await ok('ifcsheet_annotate', { document_id, label_preset: 'Exact' });
    expect(first.label_preset).toEqual({ name: 'Exact', labels_placed: expect.any(Number), label_types_missing: [] });
    expect(first.label_preset.labels_placed).toBeGreaterThan(0);
    expect(first.added).toBe(first.label_preset.labels_placed);
    expect(first.views.every((v) => v.kind === 'plan')).toBe(true);
    const again = await ok('ifcsheet_annotate', { document_id, label_preset: 'Exact' });
    expect(again.label_preset.labels_placed).toBe(0);
    expect(again.added).toBe(0);
  }, 300_000);

  it('a wildcard widens it: IfcW* labels the windows too', async () => {
    const exact = await labelsOf('Exact');
    const wild = await labelsOf('Wild');
    expect(wild.label_preset.labels_placed).toBeGreaterThan(exact.label_preset.labels_placed);
  }, 300_000);

  it('a model condition reads the opened file\'s name: AC20-FZK-* takes the walls, another model none', async () => {
    const exact = await labelsOf('Exact');
    expect((await labelsOf('Haus walls')).label_preset.labels_placed).toBe(exact.label_preset.labels_placed);
    expect((await labelsOf('Other model')).label_preset.labels_placed).toBe(0);
  }, 300_000);

  it('with commands it runs beside them: the tags and the labels are both placed', async () => {
    const both = await labelsOf('Exact', { commands: ['tag'] });
    expect(both.label_preset.labels_placed).toBeGreaterThan(0);
    expect(both.added).toBeGreaterThan(both.label_preset.labels_placed);
  }, 300_000);

  it('says which label types the preset names and the project lacks, and refuses a preset the project does not have', async () => {
    const ghost = await labelsOf('Ghost');
    expect(ghost.label_preset).toEqual({ name: 'Ghost', labels_placed: 0, label_types_missing: ['No such type'] });
    await refused('ifcsheet_annotate', { document_id: await project(), label_preset: 'Nope' }, 'the project has no label preset "Nope"; it has "Exact", "Wild", "Haus walls", "Other model", "Ghost"');
  }, 300_000);
});
