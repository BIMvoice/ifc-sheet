/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/** An .ifczip through the MCP server's drawing-set tools: opened as the model it holds, within the server's size limit once unpacked. */

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { crc32, deflateRawSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { InMemoryModelRegistry, type ToolContext } from '../context.js';
import { ifcsheetOpenModel } from './ifcsheet.js';

const MODEL = readFileSync(fileURLToPath(new URL('../../../ifcsheet/src/__fixtures__/one-building.ifc', import.meta.url)));
/** A zip of one deflated `model.ifc`: local header, data, central directory, end record. */
function zipOf(data: Uint8Array): string {
  const name = Buffer.from('model.ifc');
  const packed = deflateRawSync(data);
  // Version 20, no flags, deflate, no time or date; then the checksum, both sizes and the name's length.
  const common = Buffer.alloc(26);
  common.writeUInt16LE(20, 0);
  common.writeUInt16LE(8, 4);
  common.writeUInt32LE(crc32(data), 10);
  common.writeUInt32LE(packed.length, 14);
  common.writeUInt32LE(data.length, 18);
  common.writeUInt16LE(name.length, 22);
  const local = Buffer.concat([Buffer.from('PK\x03\x04', 'latin1'), common, name, packed]);
  const central = Buffer.concat([Buffer.from('PK\x01\x02\x14\x00', 'latin1'), common, Buffer.alloc(14), name]);
  const end = Buffer.alloc(22);
  end.write('PK\x05\x06', 'latin1');
  end.writeUInt16LE(1, 8);
  end.writeUInt16LE(1, 10);
  end.writeUInt32LE(central.length, 12);
  end.writeUInt32LE(local.length, 16);
  return Buffer.concat([local, central, end]).toString('base64');
}
const open = (base64: string, config: object) => ifcsheetOpenModel.handler({ ifc_base64: base64, name: 'model.ifczip' }, { registry: new InMemoryModelRegistry(), config } as unknown as ToolContext);

describe('ifcsheet_open_model on an .ifczip', () => {
  it('opens the model inside, on a local and on a hosted server', async () => {
    const zip = zipOf(MODEL);
    for (const config of [{}, { hosted: true, maxModelBytes: 1024 * 1024 }]) {
      const { storeyCount } = (await open(zip, config)).structuredContent as { storeyCount: number };
      expect(storeyCount).toBeGreaterThan(0);
    }
  }, 60_000);

  it('refuses a small zip whose model is over the server\'s limit once unpacked', async () => {
    const bomb = zipOf(new Uint8Array(20 * 1024 * 1024));
    await expect(open(bomb, { hosted: true, maxModelBytes: 1024 * 1024 })).rejects.toThrow(/over the 1\.0 MiB limit/);
  }, 60_000);
});
