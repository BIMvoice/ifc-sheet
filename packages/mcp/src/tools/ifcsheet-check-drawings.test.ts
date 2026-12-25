/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * `ifcsheet_check_drawings` (#994), end to end over the stdio transport on AC20-FZK-Haus: the set as generated has no fault, the set
 * annotated has the one the command line's `check-drawings --annotate` lists, with two figures dragged it has three, paging and filters narrow the list, nothing in the set
 * changes (undo has nothing to take back), and a wrong argument is refused.
 */

import { existsSync, readFileSync } from 'node:fs';
import { mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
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
// The command line, where the engine's package says its binary is.
const ENGINE = new URL('../../../ifcsheet/', import.meta.url);
const CLI = fileURLToPath(new URL((JSON.parse(readFileSync(new URL('package.json', ENGINE), 'utf8')) as { bin: { ifcsheet: string } }).bin.ifcsheet, ENGINE));
const missing = !existsSync(FZK) ? 'AC20-FZK-Haus.ifc not found' : !existsSync(WASM) ? 'wasm bundle not built: run `pnpm build:wasm:fetch`' : !existsSync(CLI) ? 'the engine is not built: run `pnpm --filter @bimvoice/ifcsheet build`' : null;
if (missing) console.warn(`[mcp] skipping the ifcsheet_check_drawings tests: ${missing}; run \`pnpm fixtures\` and build the packages`);

interface Fault { kind: string; sheet: string; severity: string; safe_fix: boolean; at: { x: number }; items: { entity?: string }[]; message: string; value?: number }
interface Report { counts: { total: number; errors: number; warnings: number; by_kind: Record<string, number> }; faults: Fault[]; next_offset?: number; message?: string; details?: unknown }
interface ToolInfo { name: string; scope?: string; inputSchema: { required: string[]; additionalProperties: boolean; properties: { kinds: { items: { enum: string[] } }; limit: { maximum: number } } } }
type Reply = { result?: { isError?: boolean; structuredContent?: Report; content?: { text: string }[]; tools?: ToolInfo[] }; error?: unknown };

describe.skipIf(missing !== null)('ifcsheet_check_drawings over stdio on AC20-FZK-Haus', () => {
  let tmp: string;
  let stdin: PassThrough;
  let transport: StdioTransport;
  let nextId = 1, nextFile = 0;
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
  const ok = async (name: string, args: Record<string, unknown>) => {
    const r = await tool(name, args);
    expect(r.isError, `${name}: ${JSON.stringify(r.content)}`).toBeFalsy();
    return r.structuredContent as Report & { document_id: string; model_id: string };
  };
  /** A tool call that must be refused, with `message` in the reason. */
  const refused = async (name: string, args: Record<string, unknown>, message: string | RegExp) => {
    const r = await tool(name, args);
    expect(r.isError, `${name} ${JSON.stringify(args)} should be refused`).toBe(true);
    const reason = `${r.structuredContent?.message ?? r.content?.[0]?.text ?? ''} ${JSON.stringify(r.structuredContent?.details ?? {})}`;
    expect(reason).toMatch(message instanceof RegExp ? message : new RegExp(message.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
    return r.structuredContent;
  };
  const generate = async () => (await ok('ifcsheet_generate_set', { model_id: modelId })).document_id as string;
  /** The annotated set with two figures dragged in its project file, faults the annotation no longer makes: "5.45" far from its line (a safe fix), "11.40" onto the attic's roof wall (none). */
  const generateDragged = async (): Promise<string> => {
    const document_id = await generate(), file_path = join(tmp, `dragged-${++nextFile}.ifclite-project.json`);
    await ok('ifcsheet_annotate', { document_id });
    await ok('ifcsheet_save_project', { document_id, file_path });
    const project = JSON.parse(await readFile(file_path, 'utf8')) as { drafts: { shape: { type: string; a: { x: number; y: number }; b: { x: number; y: number }; textAt?: unknown } }[] };
    let dragged = 0;
    for (const { shape: s } of project.drafts) {
      if (s.type !== 'dimension' || s.textAt) continue;
      const length = Math.hypot(s.b.x - s.a.x, s.b.y - s.a.y), mid = { x: (s.a.x + s.b.x) / 2, y: (s.a.y + s.b.y) / 2 };
      const by = Math.abs(length - 5.45) < 0.005 ? { x: -1.75, y: 0 } : Math.abs(length - 11.4) < 0.005 ? { x: 0, y: -0.35 } : null;
      if (by) { s.textAt = { x: mid.x + by.x, y: mid.y + by.y }; dragged++; }
    }
    expect(dragged).toBe(2);
    await writeFile(file_path, JSON.stringify(project));
    return (await ok('ifcsheet_load_project', { model_id: modelId, project_path: file_path })).document_id;
  };

  beforeAll(async () => {
    tmp = await realpath(await mkdtemp(join(tmpdir(), 'ifcsheet-mcp-check-drawings-')));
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
    await call('initialize', { protocolVersion: PROTOCOL_VERSION, capabilities: {}, clientInfo: { name: 'ifcsheet-check-drawings-test', version: '0' } });
    modelId = (await ok('ifcsheet_open_model', { file_path: FZK })).model_id;
  }, 120_000);

  afterAll(async () => {
    transport?.close();
    if (tmp) await rm(tmp, { recursive: true, force: true });
  });

  it('advertises the tool with its kinds, read-only', async () => {
    const tool = (await call('tools/list')).result!.tools!.find((t) => t.name === 'ifcsheet_check_drawings')!;
    expect(tool.scope ?? 'read').toBe('read');
    expect(tool.inputSchema.required).toEqual(['document_id']);
    expect(tool.inputSchema.properties.kinds.items.enum).toContain('text-over-text');
    expect(tool.inputSchema.properties.limit.maximum).toBe(200);
    expect(tool.inputSchema.additionalProperties).toBe(false);
  });

  it('finds no fault on the set as generated, and the faults of the annotated set, in one order, paged and filtered', async () => {
    const plain = await generate();
    const bare = await ok('ifcsheet_check_drawings', { document_id: plain });
    expect(bare.counts.total).toBe(0);
    expect(bare.faults).toEqual([]);
    await ok('ifcsheet_annotate', { document_id: plain });
    // It had one long-leader: the "7.11" far along its line is back on it since a room's name steps aside for a dimension (`room-labels.ts`).
    expect((await ok('ifcsheet_check_drawings', { document_id: plain })).counts.by_kind).toEqual({});
    const document_id = await generateDragged();
    const all = await ok('ifcsheet_check_drawings', { document_id });
    expect(all.counts).toEqual({ total: 2, errors: 0, warnings: 2, by_kind: { 'text-over-cut': 1, 'long-leader': 1 } });
    expect(all.faults.map((f) => f.kind)).toEqual(['text-over-cut', 'long-leader']);
    for (const f of all.faults) {
      expect(f).toMatchObject({ sheet: 'A-101', severity: 'warning', safe_fix: f.message.includes('5.45') });
      expect(f.at.x).toBeGreaterThan(0);
      expect(f.items[0].entity).toMatch(/^draft-/);
      expect(f.message).toMatch(/mm|outline/);
    }
    expect(all.faults[1].value).toBeGreaterThan(15);
    // Paging.
    const one = await ok('ifcsheet_check_drawings', { document_id, limit: 1 });
    expect(one.faults.map((f) => f.kind)).toEqual(['text-over-cut']);
    expect(one.next_offset).toBe(1);
    const rest = await ok('ifcsheet_check_drawings', { document_id, limit: 2, offset: 1 });
    expect(rest.faults.map((f) => f.kind)).toEqual(['long-leader']);
    expect(rest.next_offset).toBeUndefined();
    // Filters: the kind, the severity, a sheet without the faults, a looser leader.
    expect((await ok('ifcsheet_check_drawings', { document_id, kinds: ['long-leader'] })).faults).toHaveLength(1);
    expect((await ok('ifcsheet_check_drawings', { document_id, severity: 'error' })).faults).toEqual([]);
    expect((await ok('ifcsheet_check_drawings', { document_id, sheets: ['A-201'] })).faults).toEqual([]);
    expect((await ok('ifcsheet_check_drawings', { document_id, max_leader_mm: 40 })).counts.by_kind).toEqual({ 'text-over-cut': 1 });
    // Read-only: undo takes back the annotation, not a check.
    await ok('ifcsheet_undo', { document_id: plain });
    expect((await ok('ifcsheet_check_drawings', { document_id: plain })).counts.total).toBe(0);
  }, 300_000);

  it('ifcsheet_fix_drawings puts the far figure back in one step, proved on the redrawn sheets; a dry run and an undo change nothing', async () => {
    await refused('ifcsheet_fix_drawings', { document_id: await generate() }, /no drafted annotation/);
    const document_id = await generateDragged();
    type Fixed = { applied: { kind: string; do: string; entity: string }[]; reverted: unknown[]; before: { total: number; by_kind: Record<string, number> }; after: { total: number; by_kind: Record<string, number> } };
    const dry = (await ok('ifcsheet_fix_drawings', { document_id, dry_run: true })) as unknown as Fixed;
    expect(dry.applied.map((a) => [a.kind, a.do])).toEqual([['long-leader', 'default-figure-place']]);
    expect((await ok('ifcsheet_check_drawings', { document_id })).counts.by_kind).toEqual({ 'text-over-cut': 1, 'long-leader': 1 });
    const fixed = (await ok('ifcsheet_fix_drawings', { document_id })) as unknown as Fixed;
    expect(fixed.reverted).toEqual([]);
    expect(fixed.before.by_kind).toEqual({ 'text-over-cut': 1, 'long-leader': 1 });
    expect(fixed.after.by_kind).toEqual({ 'text-over-cut': 1 });
    expect((await ok('ifcsheet_check_drawings', { document_id })).counts.by_kind).toEqual({ 'text-over-cut': 1 });
    expect(((await ok('ifcsheet_fix_drawings', { document_id })) as unknown as Fixed).applied).toEqual([]);
    await ok('ifcsheet_undo', { document_id });
    expect((await ok('ifcsheet_check_drawings', { document_id })).counts.by_kind).toEqual({ 'text-over-cut': 1, 'long-leader': 1 });
  }, 300_000);

  it('refuses a sheet, a kind or a limit it does not know', async () => {
    const document_id = await generate();
    await refused('ifcsheet_check_drawings', { document_id, sheets: ['Z-999'] }, "No sheet 'Z-999'");
    await refused('ifcsheet_check_drawings', { document_id, kinds: ['crooked'] }, /Input validation failed.*crooked/);
    await refused('ifcsheet_check_drawings', { document_id, limit: 1000 }, /Input validation failed.*limit/);
    await refused('ifcsheet_check_drawings', { document_id: 'sheetset-999' }, 'No drawing set');
  }, 120_000);
});
