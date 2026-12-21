/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * A DXF's structure, checked the way a CAD reader's audit does (ezdxf `audit`, AutoCAD's AUDIT): what one record names must exist,
 * so the file opens without repairs. CI has no ezdxf; this covers the rules our writer can break (DXF round-trip check, 2026-12-21).
 */

interface Rec { section: string; type: string; codes: [string, string][] }

function recordsOf(dxf: string): Rec[] {
  const l = dxf.split(/\r?\n/);
  const out: Rec[] = [];
  let section = '';
  for (let i = 0; i + 1 < l.length; i += 2) {
    const code = l[i].trim(), value = l[i + 1];
    if (code === '0') {
      out.push({ section, type: value.trim(), codes: [] });
      continue;
    }
    const last = out[out.length - 1];
    // A SECTION's first code names it; a header variable such as $DIMSTYLE also uses code 2.
    if (last?.type === 'SECTION' && code === '2' && last.codes.length === 0) section = last.section = value.trim();
    last?.codes.push([code, value]);
  }
  return out;
}

const first = (r: Rec, code: string) => r.codes.find(([c]) => c === code)?.[1];
const all = (r: Rec, code: string) => r.codes.filter(([c]) => c === code).map(([, v]) => v);
const DRAWN = new Set(['LINE', 'LWPOLYLINE', 'ARC', 'CIRCLE', 'TEXT', 'MTEXT', 'HATCH', 'SOLID', 'INSERT', 'DIMENSION', 'ATTRIB', 'ATTDEF', 'POINT', 'ELLIPSE', 'SPLINE']);

/** Every rule the file breaks, one line each; empty when it is sound. */
export function dxfAudit(dxf: string): string[] {
  const recs = recordsOf(dxf);
  const problems: string[] = [];
  const tableNames = (type: string) => new Set(recs.filter((r) => r.section === 'TABLES' && r.type === type).map((r) => first(r, '2') ?? ''));
  const layers = tableNames('LAYER'), ltypes = tableNames('LTYPE'), styles = tableNames('STYLE'), dimstyles = tableNames('DIMSTYLE');
  const records = tableNames('BLOCK_RECORD');
  const blocks = new Set(recs.filter((r) => r.section === 'BLOCKS' && r.type === 'BLOCK').map((r) => first(r, '2') ?? ''));
  const styleHandles = new Set(recs.filter((r) => r.type === 'STYLE').map((r) => first(r, '5') ?? ''));

  // Handles: unique, and below the seed the next writer would hand out.
  const handles = new Map<string, number>();
  // (The header's $HANDSEED is written with code 5 too: it is no record's handle.)
  for (const r of recs) if (r.section !== 'HEADER') for (const h of [...all(r, '5'), ...all(r, '105')]) handles.set(h, (handles.get(h) ?? 0) + 1);
  for (const [h, n] of handles) if (n > 1) problems.push(`handle ${h} used ${n} times`);
  const header = recs.filter((r) => r.section === 'HEADER').flatMap((r) => r.codes);
  const seedAt = header.findIndex(([c, v]) => c === '9' && v.trim() === '$HANDSEED');
  const seedValue = seedAt >= 0 ? parseInt(header[seedAt + 1]?.[1] ?? '0', 16) : NaN;
  const maxHandle = Math.max(...[...handles.keys()].map((h) => parseInt(h, 16)).filter(Number.isFinite));
  if (seedAt < 0) problems.push('no $HANDSEED');
  else if (!(seedValue > maxHandle)) problems.push(`$HANDSEED ${seedValue.toString(16)} is not above the last handle ${maxHandle.toString(16)}`);

  // Block records and blocks pair up.
  for (const b of blocks) if (!records.has(b)) problems.push(`block ${b} has no BLOCK_RECORD`);
  for (const b of records) if (!blocks.has(b)) problems.push(`BLOCK_RECORD ${b} has no block`);

  // What each entity names exists.
  for (const r of recs) {
    if ((r.section !== 'ENTITIES' && r.section !== 'BLOCKS') || !DRAWN.has(r.type)) continue;
    const at = `${r.type} ${first(r, '5') ?? '?'}`;
    const owner = first(r, '330');
    if (!owner || !handles.has(owner)) problems.push(`${at}: owner ${owner ?? '(none)'} does not exist`);
    const layer = first(r, '8');
    if (layer === undefined || (layer !== '0' && !layers.has(layer))) problems.push(`${at}: layer ${layer ?? '(none)'} is not in the LAYER table`);
    const ltype = first(r, '6');
    if (ltype !== undefined && !/^(BYLAYER|BYBLOCK)$/i.test(ltype) && !ltypes.has(ltype)) problems.push(`${at}: line type ${ltype} is not in the LTYPE table`);
    if ((r.type === 'TEXT' || r.type === 'MTEXT' || r.type === 'ATTRIB' || r.type === 'ATTDEF') && first(r, '7') !== undefined && !styles.has(first(r, '7')!)) problems.push(`${at}: text style ${first(r, '7')} is not in the STYLE table`);
    if (r.type === 'INSERT' && !blocks.has(first(r, '2') ?? '')) problems.push(`${at}: block ${first(r, '2')} does not exist`);
    if (r.type === 'DIMENSION') {
      if (!blocks.has(first(r, '2') ?? '')) problems.push(`${at}: block ${first(r, '2')} does not exist`);
      if (!dimstyles.has(first(r, '3') ?? 'Standard')) problems.push(`${at}: dimension style ${first(r, '3')} does not exist`);
    }
    if (r.type === 'LWPOLYLINE' && Number(first(r, '90')) !== all(r, '10').length) problems.push(`${at}: says ${first(r, '90')} vertices, has ${all(r, '10').length}`);
  }
  // A dimension style's text style (DIMTXSTY) is a STYLE.
  for (const r of recs) {
    if (r.type !== 'DIMSTYLE') continue;
    const text = first(r, '340');
    if (text !== undefined && !styleHandles.has(text)) problems.push(`DIMSTYLE ${first(r, '2')}: text style handle ${text} is not a STYLE`);
  }
  return problems;
}
