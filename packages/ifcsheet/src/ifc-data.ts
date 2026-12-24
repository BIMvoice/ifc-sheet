/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Whether a file that is not IFCX holds any IFC data, asked before the parser runs: on such a file the parser
 * logs its own stack trace and hands back an empty model, which the commands then described as having no geometry.
 */

/** STEP opens with this, after an optional byte order mark and blank space. */
// Whitespace and /* comments */ may come before the keyword (ISO 10303-21 allows a comment between any two tokens).
// The comment is matched unrolled (no lazy `[\s\S]*?`), so a file of many comments and no keyword fails at once instead of backtracking.
export const STEP_HEAD = /^\uFEFF?(?:\s|\/\*[^*]*\*+(?:[^/*][^*]*\*+)*\/)*ISO-10303-21\s*;/;
const DATA_SECTION = /\bDATA\s*[;(]/;
const ENTITY = /#\d+\s*=/;
const CHUNK = 64 * 1024;
/** Carried into the next chunk, so a marker cut by the boundary is still found. */
const OVERLAP = 64;

/**
 * True for a STEP file with at least one `#n=` entity in its DATA section. Reads no further than the first one.
 * A zip is false: `openModel` unpacks an `.ifczip` before it asks.
 */
export function holdsStepData(bytes: Uint8Array): boolean {
  const decoder = new TextDecoder();
  let inData = false;
  let carry = '';
  for (let at = 0; at < bytes.byteLength; at += CHUNK) {
    let text = carry + decoder.decode(bytes.subarray(at, at + CHUNK));
    if (at === 0 && !STEP_HEAD.test(text)) return false;
    if (!inData) {
      const data = DATA_SECTION.exec(text);
      if (data) {
        inData = true;
        text = text.slice(data.index + data[0].length);
      }
    }
    if (inData && ENTITY.test(text)) return true;
    carry = text.slice(-OVERLAP);
  }
  return false;
}
