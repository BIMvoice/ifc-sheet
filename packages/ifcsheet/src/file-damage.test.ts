/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/** Which files are told to be cut off or damaged, and which are not: whole files with odd endings, and every IFC model committed here. */

import { execFileSync } from 'node:child_process';
import { readFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { IfcParser, contiguousSourceBytes } from '@ifc-lite/parser';
import { describe, expect, it, vi } from 'vitest';
import { fileDamageOf, isCutOff } from './file-damage.js';

const REPO = fileURLToPath(new URL('../../../', import.meta.url));
const HEAD = "ISO-10303-21;\nHEADER;\nFILE_DESCRIPTION((''),'2;1');\nFILE_NAME('h.ifc','',(''),(''),'','','');\nFILE_SCHEMA(('IFC4'));\nENDSEC;\n";
const RECORDS = "DATA;\n#1=IFCPROJECT('0000000000000000000001',$,'House',$,$,$,$,$,$);\n#2=IFCCARTESIANPOINT((0.,0.,0.));\n#3=IFCCARTESIANPOINT((1.,0.,0.));\n";
const WHOLE = `${HEAD}${RECORDS}ENDSEC;\nEND-ISO-10303-21;\n`;

const source = (text: string) => contiguousSourceBytes(new TextEncoder().encode(text));
const cutOff = (text: string) => isCutOff(source(text));

async function damageOf(bytes: Uint8Array) {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  try {
    return fileDamageOf(await new IfcParser().parseColumnar(bytes.slice().buffer));
  } finally {
    warn.mockRestore();
  }
}

describe('a cut-off file', () => {
  it.each([
    ['inside a number', WHOLE.slice(0, WHOLE.indexOf('(1.,0') + 3)],
    ['inside a string', WHOLE.slice(0, WHOLE.indexOf('House') + 2)],
    ['between two records', WHOLE.slice(0, WHOLE.indexOf('#3='))],
    ['after the last record', WHOLE.slice(0, WHOLE.lastIndexOf('ENDSEC'))],
    ['in its second DATA section', `${HEAD}${RECORDS}ENDSEC;\nDATA;\n#4=IFCCARTESIANPOINT((1.,`],
    ['and padded with zero bytes, as a download that stopped is', `${WHOLE.slice(0, WHOLE.indexOf('#3='))}${'\0'.repeat(100_000)}`],
    ['in a record longer than the part read', `${HEAD}${RECORDS}#4=IFCCARTESIANPOINTLIST3D((${'(0.,0.,0.),'.repeat(20_000)}`],
    ['with a comment near the cut', `${HEAD}${RECORDS}/* walls */\n#4=IFCWALL('00`],
  ])('cut %s', (_, text) => expect(cutOff(text)).toBe(true));
});

describe('a whole file', () => {
  it.each([
    ['as exported', WHOLE],
    ['with no line end after the last keyword', WHOLE.trimEnd()],
    ['with Windows line ends', WHOLE.replaceAll('\n', '\r\n')],
    ['with old Mac line ends', WHOLE.replaceAll('\n', '\r')],
    ['on one line', WHOLE.replaceAll('\n', '')],
    ['with blank lines after it', `${WHOLE}\n\n \t\r\n`],
    ['with a comment after it that quotes a record', `${WHOLE}/* was #7=IFCWALL('x'); */\n`],
    ['with a comment before the last keyword', WHOLE.replace('END-ISO', '/* #9=IFCWALL( */ END-ISO')],
    ['with a comment after it longer than the part first read', `${WHOLE}/* ${'#7=IFCWALL($); '.repeat(10_000)}*/\n`],
    ['with blank space after it longer than the part first read', `${WHOLE}${' '.repeat(200_000)}`],
    ['padded with zero bytes', `${WHOLE}${'\0'.repeat(200_000)}`],
    ['that lacks only the very last keyword', WHOLE.slice(0, WHOLE.indexOf('END-ISO'))],
    ['cut inside the very last keyword', WHOLE.slice(0, WHOLE.indexOf('END-ISO') + 9)],
    ['with two DATA sections', `${HEAD}${RECORDS}ENDSEC;\nDATA;\n#4=IFCWALL($);\nENDSEC;\nEND-ISO-10303-21;\n`],
  ])('is not flagged %s', (_, text) => expect(cutOff(text)).toBe(false));

  it('is not asked of a file that is not STEP', () => {
    expect(cutOff('{"header":{"ifcxVersion":"x"}}')).toBe(false);
    expect(cutOff('')).toBe(false);
  });
});

describe('a file damaged in the middle', () => {
  it('is told by a record the scan could not read', async () => {
    const lostSemicolon = WHOLE.replace('((0.,0.,0.));', '((0.,0.,0.))x');
    expect(await damageOf(new TextEncoder().encode(lostSemicolon))).toBe('unread-records');
    expect(await damageOf(new TextEncoder().encode(WHOLE))).toBeUndefined();
  });
});

it('reads only the two ends of a large file', () => {
  const size = 200 * 1024 * 1024;
  let read = 0;
  const large = { byteLength: size, decodeUtf8: (start: number, end: number) => {
    read += end - start;
    return start === 0 ? WHOLE : `#9=IFCWALL($);\n${WHOLE.slice(-30)}`;
  } };
  expect(isCutOff(large)).toBe(false);
  expect(read).toBeLessThanOrEqual(128 * 1024);
});

it('flags no IFC model committed in this repository', async () => {
  const files = execFileSync('git', ['ls-files', '-z', '*.ifc', '*.IFC'], { cwd: REPO, encoding: 'utf8' }).split('\0').filter(Boolean);
  expect(files.length).toBeGreaterThan(400);
  const flagged: string[] = [];
  for (const file of files) {
    if (statSync(REPO + file).size === 0) continue;
    const damage = await damageOf(new Uint8Array(readFileSync(REPO + file)));
    if (damage) flagged.push(`${file}: ${damage}`);
  }
  expect(flagged).toEqual([]);
}, 300_000);
