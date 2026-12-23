/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Whether a STEP file that opened lost part of what it held: a download or a copy that stopped half way, or bytes
 * damaged in the middle. The parser reads what it can and says nothing, so the drawings came out with parts missing.
 * Asked of the parsed model, by the command line, the MCP server and the app alike. It reads the two ends of the file
 * and what the scan already counted, never the whole file again.
 */

import type { IfcDataStore } from '@ifc-lite/parser';
import { STEP_HEAD } from './ifc-data.js';

/** `cut-off`: the end of the file is missing. `unread-records`: the end is there, and the scan dropped a record it could not read. */
export type FileDamage = 'cut-off' | 'unread-records';

const WINDOW = 64 * 1024;
/** The furthest back the end is looked for, behind a long trailing comment or padding. */
const MAX_WINDOW = 16 * 1024 * 1024;
/** What closes a DATA section, and the file. An exporter writes both after the last record. */
const CLOSING = /\b(?:END-ISO-10303-21|ENDSEC)\b/g;
const DECLARATION = /#\d+\s*=/;
/** A string (a doubled quote inside one reads as two strings side by side) or a comment: `#12=` inside either is text. */
const STRING_OR_COMMENT = /'[^']*'|\/\*[\s\S]*?\*\//g;
/** The end of a file may lie behind a comment or padding longer than the window. */
const MAY_HIDE_THE_END = /\*\/|^[\s\0]*$/;

type Source = Pick<IfcDataStore['source'], 'byteLength' | 'decodeUtf8'>;

/** True when no `ENDSEC` or `END-ISO-10303-21` follows the last record: blank space, padding and comments after them are fine. */
export function isCutOff(source: Source): boolean {
  const size = source.byteLength;
  if (!STEP_HEAD.test(source.decodeUtf8(0, WINDOW))) return false;
  for (let window = WINDOW; ; window *= 16) {
    const from = Math.max(0, size - window);
    const tail = source.decodeUtf8(from, size);
    const last = [...tail.matchAll(CLOSING)].at(-1);
    // The last one closes the HEADER, or an earlier DATA section, when a record follows it.
    if (last) return DECLARATION.test(tail.slice(last.index + last[0].length).replace(STRING_OR_COMMENT, ' '));
    if (from === 0 || window >= MAX_WINDOW || !MAY_HIDE_THE_END.test(tail)) return true;
  }
}

/**
 * What is wrong with the file `ds` was parsed from, or undefined. A model with no entity is not damaged but unreadable, which is said
 * elsewhere; a store with no STEP source (IFCX, GLB, a server's) has nothing to ask.
 */
export function fileDamageOf(ds: Pick<IfcDataStore, 'source' | 'entityCount' | 'malformedRecordCount'>): FileDamage | undefined {
  if (ds.entityCount === 0 || !ds.source?.byteLength) return undefined;
  if (isCutOff(ds.source)) return 'cut-off';
  return (ds.malformedRecordCount ?? 0) > 0 ? 'unread-records' : undefined;
}

/** The one sentence that says so, naming the file as the person gave it. The app has it in its own languages. */
export function fileDamageNote(file: string, damage: FileDamage): string {
  return damage === 'cut-off'
    ? `${file} looks cut off, so the drawings may be incomplete; export it again.`
    : `${file} looks damaged (part of it could not be read), so the drawings may be incomplete; export it again.`;
}
