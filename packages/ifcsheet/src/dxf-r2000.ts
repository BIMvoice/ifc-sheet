/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * DXF R2000 (AC1015) for drawing exports — what CAD layers need: every
 * layer with its colour (ACI and true colour), line type and line weight,
 * entities BYLAYER unless they differ from their layer.
 *
 * A complete minimal R2000 document (tables, blocks, layouts, dictionaries —
 * what strict readers expect) is kept as a skeleton file; this writer adds
 * line types to its LTYPE table, layers to its LAYER table and entities to
 * ENTITIES, with handles above the skeleton's, and sets $HANDSEED. Text is
 * written as windows-1252 (`encodeDxfCp1252`), declared in the header; a TEXT letter outside windows-1252 (ă, ș, ț) is written as the
 * `\U+XXXX` escape that R2000 readers decode (#617), where a plain encode would have made it `?`.
 */

import { uniqueTag, type DxfTextOptions } from './dxf-attribute.js';
import { joinRuns, type PrintedVertex } from './dxf-join.js';
import { encodeDxfCp1252 } from '@ifc-lite/drawing-2d';
import { LINE_TYPE_NAME, lineTypeRecords } from './dxf-line-types.js';
import { arcThrough } from './figure-leader.js';
import type { HatchPattern } from './hatch-pattern.js';
import { DXF_R2000_SKELETON as skeleton } from './dxf-r2000-skeleton.js';
import { blockBody, blockRecord, dimensionCodes, dimStyleKey, dimStyleRecord, figureStyle, measuredOf, type DimensionPoints, type DimStyleSpec } from './dxf-dimension.js';
import { curvedCodes, type CurvedPoints } from './dxf-dimension-curved.js';
import { INTER, textStyleName, textStyleRecord, type DxfTextFace } from './dxf-text-style.js';
import { aciOf, dxfLineWeight, trueColor } from './dxf-colour.js';

type P = { x: number; y: number };

/** Skeleton handles: the LTYPE and LAYER tables, model space's block record, the plot-style placeholder. */
const LAYER_TABLE = '1';
const STYLE_TABLE = '5';
const MODEL_SPACE = '17';
const PLOT_STYLE = '13';
const FIRST_HANDLE = 0x100;
/** Where the skeleton's DIMSTYLE table, its BLOCK_RECORD table and its BLOCKS section end: each occurs once in it. */
const DIMSTYLES_END = '  0\nENDTAB\n  0\nTABLE\n  2\nBLOCK_RECORD\n';
const BLOCK_RECORDS_END = '*Paper_Space\n340\n1E\n  0\nENDTAB';
const BLOCKS_END = '100\nAcDbBlockEnd\n  0\nENDSEC';

export { aciOf, dxfLineWeight, rgbOf } from './dxf-colour.js';

/**
 * A TEXT value for a windows-1252 file: a character windows-1252 has no byte for becomes `\U+XXXX` (one per UTF-16 unit, uppercase hex), which AutoCAD and
 * the readers that follow it decode; a literal `\U+` in the value is escaped first so it is not read back as one.
 */
export const escapeDxfText = (value: string): string =>
  value.replace(/\\U\+/gi, '\\U+005CU+').replace(/[^\x20-\x7e\u00a0-\u00ff]/gu, (ch) => {
    if (!encodeDxfCp1252(ch).hadUnmappable) return ch;
    return Array.from({ length: ch.length }, (_, i) => `\\U+${ch.charCodeAt(i).toString(16).toUpperCase().padStart(4, '0')}`).join('');
  });

const fmt = (v: number) => (Number.isFinite(v) ? Number(v.toFixed(4)).toString() : '0');
/** A polyline's vertices as printed, without a vertex that prints as the one before it, nor (closed) a last that prints as the first. */
function printedVertices(pts: readonly P[], closed: boolean): [string, string][] {
  const out: [string, string][] = [];
  for (const p of pts) {
    const v: [string, string] = [fmt(p.x), fmt(p.y)];
    const last = out[out.length - 1];
    if (!last || last[0] !== v[0] || last[1] !== v[1]) out.push(v);
  }
  const first = out[0];
  const last = out[out.length - 1];
  if (closed && out.length > 2 && first && last && first[0] === last[0] && first[1] === last[1]) out.pop();
  return out;
}
const safeName = (s: string) => s.replace(/[<>/\\":;?*|=`]/g, '_').trim().slice(0, 255) || '0';

/**
 * A project line type's name as a DXF table name: ASCII only (a letter outside windows-1252, such as ș, ț or ă, would be written as `?`,
 * and two such names would collide), diacritics reduced to their base letter, anything else `_`. The project keeps the display name.
 */
export const ltypeName = (name: string): string =>
  name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9$-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 255) || 'LTYPE';


export interface PenSpec {
  color: string;
  /** A built-in line type or the id of a project line type defined on the writer (`defineLineType`); anything else is continuous. */
  lineType?: string;
  /** False: the layer does not plot. */
  print?: boolean;
  /** Millimetres. */
  lineWeight?: number;
}

interface Layer { color: string; lineType: string; lineWeight: number; print: boolean }

export class DxfR2000 {
  private readonly layers = new Map<string, Layer>();
  private out: string[] = [];
  /** Who the entities written now belong to: model space, or the block being drawn (`dimension`). */
  private owner = MODEL_SPACE;
  /** The blocks, by the key their writer gave: a dimension's anonymous `*D` block, a door's or window's symbol (`symbol`). */
  private readonly blocks = new Map<string, { name: string; record: string; begin: string; end: string; anonymous: boolean; entities: string[] }>();
  private readonly attributes = new Map<string, { body: string[]; tag: string; layer: string; pen?: PenSpec }[]>();
  private readonly dimStyles = new Map<string, { name: string; spec: DimStyleSpec }>();
  private handle = FIRST_HANDLE;
  /** The text styles in use, by name: one per face (`dxf-text-style`), each with the handle its STYLE record has. */
  private readonly textStyles = new Map<string, { face: DxfTextFace; handle: string }>();

  /** `patternScale` multiplies line-type dash lengths (paper mm): the view's scale for a 1:1 model export. */
  constructor(private readonly patternScale = 1) {}

  /** The line-type scale of the entities written next (group code 48), against `patternScale`; 1 writes none. */
  private entityLineTypeScale = 1;

  /**
   * The entities written from now on draw their line types `scale` times the pattern: in a working file whose viewports
   * differ in scale, each view's dashes at its own scale while the line types are defined once, at the first view's.
   */
  setEntityLineTypeScale(scale: number): void {
    this.entityLineTypeScale = Number.isFinite(scale) && scale > 0 ? scale : 1;
  }

  private readonly custom = new Map<string, { name: string; display: string; dash: number[] }>();

  /** Add a line type of the project, its dash pattern in paper mm (as `dashOf` gives for the built-in ones). */
  defineLineType(id: string, name: string, dash: readonly number[]): void {
    // Reserved: the built-in names and the two a CAD program always has (ByLayer, ByBlock). Names compare without case.
    const taken = new Set([...Object.values(LINE_TYPE_NAME), 'ByLayer', 'ByBlock', ...[...this.custom.values()].map((c) => c.name)].map((n) => n.toUpperCase()));
    let unique = ltypeName(name);
    while (taken.has(unique.toUpperCase())) unique += '_';
    this.custom.set(id, { name: unique, display: safeName(name), dash: [...dash] });
  }

  /** The DXF name of a line type; an unknown one is continuous. */
  private ltName(type: string): string {
    return (LINE_TYPE_NAME as Record<string, string>)[type] ?? this.custom.get(type)?.name ?? LINE_TYPE_NAME.continuous;
  }

  private next(): string {
    return (this.handle++).toString(16).toUpperCase();
  }

  /** Register a layer (its first pen defines it) and return its DXF name. */
  layer(raw: string, pen: PenSpec): string {
    const name = safeName(raw);
    if (!this.layers.has(name)) this.layers.set(name, { color: pen.color, lineType: pen.lineType ?? 'continuous', lineWeight: dxfLineWeight(pen.lineWeight ?? 0.25), print: pen.print !== false });
    return name;
  }

  /** Group codes for what an entity does not take BYLAYER. */
  private own(layer: string, pen?: PenSpec): string[] {
    const l = this.layers.get(layer);
    if (!pen || !l) return [];
    const out: string[] = [];
    if (aciOf(pen.color) !== aciOf(l.color) || trueColor(pen.color) !== trueColor(l.color)) out.push('62', String(aciOf(pen.color)), '420', String(trueColor(pen.color)));
    if (pen.lineType && pen.lineType !== l.lineType) out.push('6', this.ltName(pen.lineType));
    if (pen.lineWeight !== undefined && dxfLineWeight(pen.lineWeight) !== l.lineWeight) out.push('370', String(dxfLineWeight(pen.lineWeight)));
    return out;
  }

  private head(kind: string, layer: string, pen?: PenSpec): string[] {
    const scale = Math.abs(this.entityLineTypeScale - 1) > 1e-9 ? ['48', fmt(this.entityLineTypeScale)] : [];
    return ['0', kind, '5', this.next(), '330', this.owner, '100', 'AcDbEntity', '8', layer, ...this.own(layer, pen), ...scale];
  }

  line(a: P, b: P, layer: string, pen?: PenSpec): void {
    this.printedLine([fmt(a.x), fmt(a.y)], [fmt(b.x), fmt(b.y)], layer, pen);
  }

  private printedLine(a: PrintedVertex, b: PrintedVertex, layer: string, pen?: PenSpec): void {
    this.out.push(...this.head('LINE', layer, pen), '100', 'AcDbLine', '10', a[0], '20', a[1], '30', '0', '11', b[0], '21', b[1], '31', '0');
  }

  /**
   * An LWPOLYLINE through `pts`, compared as printed: a vertex that prints the same as the one before it is left out, and so is a closed
   * polyline's last vertex when it prints as its first. A polyline left with fewer than two vertices is not written. FreeCAD's DXF importer
   * aborts the whole file on a zero-length segment, which a segment shorter than the printed precision becomes.
   */
  polyline(pts: readonly P[], layer: string, pen?: PenSpec, closed = false): void {
    this.printedPolyline(printedVertices(pts, closed), layer, pen, closed);
  }

  /** One pen's lines, joined where they meet (`joinRuns`): a chain is one LWPOLYLINE, a segment that meets nothing a LINE. */
  strokes(runs: readonly { pts: readonly P[]; closed: boolean }[], layer: string, pen?: PenSpec): void {
    const printed = runs.map((r) => ({ pts: printedVertices(r.pts, r.closed), closed: r.closed })).filter((r) => r.pts.length > 1);
    for (const { pts, closed } of joinRuns(printed)) {
      if (pts.length === 2) this.printedLine(pts[0], pts[1], layer, pen);
      else this.printedPolyline(pts, layer, pen, closed);
    }
  }

  private printedPolyline(printed: readonly PrintedVertex[], layer: string, pen: PenSpec | undefined, closed: boolean): void {
    if (printed.length < 2) return;
    this.out.push(...this.head('LWPOLYLINE', layer, pen), '100', 'AcDbPolyline', '90', String(printed.length), '70', closed ? '1' : '0');
    for (const [x, y] of printed) this.out.push('10', x, '20', y);
  }

  /** A run of points stroked along one circular arc (`arcThrough`) as an exact ARC; a run that is not one stays a polyline. */
  arc(pts: readonly P[], layer: string, pen?: PenSpec): void {
    const a = arcThrough(pts);
    if (!a) return this.polyline(pts, layer, pen);
    this.out.push(...this.head('ARC', layer, pen), '100', 'AcDbCircle', '10', fmt(a.c.x), '20', fmt(a.c.y), '30', '0', '40', fmt(a.r), '100', 'AcDbArc', '50', fmt(a.startDeg), '51', fmt(a.endDeg));
  }

  /**
   * A solid fill of `loops` (the outer boundary and any holes, filled even-odd), in the colour `pen` gives: a HATCH on `layer`.
   * Loops of fewer than three points are left out.
   */
  hatch(loops: readonly (readonly P[])[], layer: string, pen?: PenSpec): void {
    const paths = loops.filter((l) => l.length >= 3);
    if (paths.length === 0) return;
    this.out.push(...this.head('HATCH', layer, pen), '100', 'AcDbHatch', '10', '0', '20', '0', '30', '0', '210', '0', '220', '0', '230', '1', '2', 'SOLID', '70', '1', '71', '0', '91', String(paths.length));
    paths.forEach((path, i) => {
      // A polyline boundary (bit 2); the first is the external one (bit 1).
      this.out.push('92', i === 0 ? '3' : '2', '72', '0', '73', '1', '93', String(path.length));
      for (const p of path) this.out.push('10', fmt(p.x), '20', fmt(p.y));
      this.out.push('97', '0');
    });
    this.out.push('75', '0', '76', '1', '98', '0');
  }

  /**
   * The same loops hatched with `pattern` (#493), a HATCH that carries the pattern's own definition lines (so a program without the
   * pattern file draws it too), `unit` DXF units per pattern millimetre. `mirrored`: the loops are in a frame whose y runs the other way
   * from the pattern's (the sheet's y is flipped into DXF), so the pattern's angles and its perpendicular offsets turn with it.
   */
  patternHatch(loops: readonly (readonly P[])[], pattern: HatchPattern, unit: number, layer: string, pen?: PenSpec, mirrored = true): void {
    const paths = loops.filter((l) => l.length >= 3);
    if (paths.length === 0 || pattern.solid || pattern.families.length === 0) return;
    const sign = mirrored ? -1 : 1;
    this.out.push(...this.head('HATCH', layer, pen), '100', 'AcDbHatch', '10', '0', '20', '0', '30', '0', '210', '0', '220', '0', '230', '1', '2', safeName(pattern.name).toUpperCase().replace(/\s+/g, '_'), '70', '0', '71', '0', '91', String(paths.length));
    paths.forEach((path, i) => {
      this.out.push('92', i === 0 ? '3' : '2', '72', '0', '73', '1', '93', String(path.length));
      for (const p of path) this.out.push('10', fmt(p.x), '20', fmt(p.y));
      this.out.push('97', '0');
    });
    // Style normal, pattern type predefined; the definition lines follow, each scaled by `unit` (dashes: positive on, negative off).
    this.out.push('75', '0', '76', '1', '52', '0', '41', '1', '77', '0', '78', String(pattern.families.length));
    for (const f of pattern.families) {
      // DXF writes the line's offset to the next line in the drawing's axes (code 45/46), while a `.pat` file gives it along and across the line:
      // turn it by the line's angle (as written, so a mirrored frame turns it the other way), or an angled family is spaced wrongly in CAD.
      const turn = (sign * f.angleDeg * Math.PI) / 180;
      const dx = f.deltaX * unit;
      const dy = sign * f.deltaY * unit;
      this.out.push('53', fmt(sign * f.angleDeg), '43', fmt(f.origin.x * unit), '44', fmt(sign * f.origin.y * unit),
        '45', fmt(dx * Math.cos(turn) - dy * Math.sin(turn)), '46', fmt(dx * Math.sin(turn) + dy * Math.cos(turn)), '79', String(f.dashes.length));
      for (const d of f.dashes) this.out.push('49', fmt(d * unit));
    }
    this.out.push('98', '0');
  }

  /** The text style of `face`, its STYLE record written with the tables. */
  private textStyle(face: DxfTextFace): { name: string; handle: string } {
    const name = textStyleName(face);
    const known = this.textStyles.get(name) ?? { face, handle: this.next() };
    this.textStyles.set(name, known);
    return { name, handle: known.handle };
  }

  /** A TEXT in `face`'s style; absent: the sheet's Inter. */
  text(at: P, value: string, height: number, layer: string, options: DxfTextOptions = {}): void {
    const body = this.textBody(at, value, height, options);
    if (body) this.out.push(...this.head('TEXT', layer, options.pen), ...body, '100', 'AcDbText');
  }

  /** A text's AcDbText codes, shared by TEXT, ATTDEF and ATTRIB; null when there is nothing to set. */
  private textBody(at: P, value: string, height: number, options: DxfTextOptions): string[] | null {
    const clean = value.replace(/[\r\n]+/g, ' ').trim();
    if (!clean || !(height > 0)) return null;
    const h = options.align === 'center' ? 1 : options.align === 'right' ? 2 : 0;
    return ['100', 'AcDbText', '10', fmt(at.x), '20', fmt(at.y), '30', '0', '40', fmt(height), '1', escapeDxfText(clean), '50', fmt(options.rotationDeg ?? 0),
      '7', this.textStyle(options.face ?? INTER).name, ...(h ? ['72', String(h), '11', fmt(at.x), '21', fmt(at.y), '31', '0'] : [])];
  }

  /** `draw`'s entities into block `key` (named `name`), its base the drawing's origin; `insertBlock` places it. */
  inBlock(key: string, name: string, draw: () => void): void {
    this.into(key, safeName(name), false, draw);
  }

  /**
   * An editable field of block `key`: an ATTDEF in the block set out as `text` writes it, and its value as an ATTRIB of the block's INSERT,
   * so a CAD user edits the value in place (the title block's sheet number, title, scale, date). `tag` is made unique in the block.
   */
  attribute(key: string, tag: string, at: P, value: string, height: number, layer: string, options: DxfTextOptions = {}): void {
    const body = this.textBody(at, value, height, options);
    if (!body) return;
    const list = this.attributes.get(key) ?? [];
    this.attributes.set(key, list);
    const own = uniqueTag(tag, list.map((a) => a.tag));
    list.push({ body, tag: own, layer, ...(options.pen ? { pen: options.pen } : {}) });
    this.into(key, key, false, () => this.out.push(...this.head('ATTDEF', layer, options.pen), ...body, '100', 'AcDbAttributeDefinition', '3', own, '2', own, '70', '0'));
  }

  /** Block `key`'s INSERT at the origin, followed by its fields' values (ATTRIB) and their SEQEND when it has any. */
  insertBlock(key: string, layer: string, pen?: PenSpec): void {
    const block = this.blocks.get(key);
    if (!block) return;
    const head = this.head('INSERT', layer, pen), handle = head[3], fields = this.attributes.get(key) ?? [];
    this.out.push(...head, '100', 'AcDbBlockReference', ...(fields.length ? ['66', '1'] : []), '2', block.name, '10', '0', '20', '0', '30', '0');
    if (!fields.length) return;
    const owner = this.owner;
    this.owner = handle;
    for (const f of fields) this.out.push(...this.head('ATTRIB', f.layer, f.pen), ...f.body, '100', 'AcDbAttribute', '2', f.tag, '70', '0');
    this.owner = owner;
    this.out.push('0', 'SEQEND', '5', this.next(), '330', handle, '100', 'AcDbEntity', '8', layer);
  }

  /**
   * A real DIMENSION, linear, radial or angular (the DXF audit's item 5): `draw` writes the dimension as it is drawn, which becomes its anonymous block, and the
   * entity points at it and at a DIMSTYLE of `style` in the file's units. Its figure is the measured one when the style writes `label`
   * the same (`figureStyle`), otherwise `label` itself.
   */
  dimension(points: DimensionPoints | CurvedPoints, style: Omit<DimStyleSpec, 'factor' | 'decimals' | 'comma'>, label: string, layer: string, pen: PenSpec | undefined, draw: () => void): void {
    const name = `*D${++this.dimensions}`;
    this.into(name, name, true, draw);
    // A radial or angular dimension always carries its figure as text (`dxf-dimension-curved.ts`).
    const figure = 'kind' in points ? null : figureStyle(label, measuredOf(points));
    const spec: DimStyleSpec = { ...style, ...(figure ?? { factor: 1, decimals: 2, comma: false }) };
    const key = dimStyleKey(spec);
    const known = this.dimStyles.get(key) ?? { name: `IFCSHEET-${this.dimStyles.size + 1}`, spec };
    this.dimStyles.set(key, known);
    this.textStyle(INTER);
    this.out.push(...this.head('DIMENSION', layer, pen), ...('kind' in points ? curvedCodes(points, name, known.name, escapeDxfText(label)) : dimensionCodes(points, name, known.name, figure ? null : escapeDxfText(label))));
  }

  private dimensions = 0;

  /** `draw`'s entities go into block `key`, made on its first use and named `name` (made unique): true when it was new. */
  private into(key: string, name: string, anonymous: boolean, draw: () => void): { fresh: boolean; name: string } {
    let block = this.blocks.get(key);
    const fresh = !block;
    if (!block) {
      const taken = new Set([...this.blocks.values()].map((b) => b.name));
      let unique = name;
      for (let n = 2; taken.has(unique); n++) unique = `${name}_${n}`;
      block = { name: unique, record: this.next(), begin: this.next(), end: this.next(), anonymous, entities: [] };
      this.blocks.set(key, block);
    }
    const [out, owner] = [this.out, this.owner];
    [this.out, this.owner] = [block.entities, block.record];
    try {
      draw();
    } finally {
      [this.out, this.owner] = [out, owner];
    }
    return { fresh, name: block.name };
  }

  /**
   * A door's or window's symbol as a named block and one INSERT at `at` (DXF audit item 7): `draw` writes its lines relative to `at`.
   * Each call with the same `key` adds to the block (a symbol's thin, heavy and dashed pens), the INSERT written by the first.
   */
  symbol(key: string, name: string, at: P, layer: string, pen: PenSpec | undefined, draw: () => void): void {
    const block = this.into(key, safeName(name), false, draw);
    if (block.fresh) this.out.push(...this.head('INSERT', layer, pen), '100', 'AcDbBlockReference', '2', block.name, '10', fmt(at.x), '20', fmt(at.y), '30', '0');
  }

  private lineTypes(): string[] {
    return lineTypeRecords(() => this.next(), this.patternScale, this.custom.values());
  }

  private layerTable(): string[] {
    const out: string[] = [];
    for (const [name, l] of this.layers) {
      if (name === '0') continue;
      out.push('0', 'LAYER', '5', this.next(), '330', LAYER_TABLE, '100', 'AcDbSymbolTableRecord', '100', 'AcDbLayerTableRecord',
        '2', name, '70', '0', '62', String(aciOf(l.color)), '420', String(trueColor(l.color)), '6', this.ltName(l.lineType), '370', String(l.lineWeight), '390', PLOT_STYLE, ...(l.print ? [] : ['290', '0']));
    }
    return out;
  }

  /** The document, windows-1252 encoded. */
  /** `insunits`: the `$INSUNITS` the drawing's unit is (default 4, millimetres). */
  bytes(comment: string, insunits = 4): Uint8Array {
    const ltypes = this.lineTypes();
    const layers = this.layerTable();
    const styles = [...this.textStyles.values()].flatMap((t) => textStyleRecord(t.face, t.handle, STYLE_TABLE));
    // A dimension's figure is the sheet's Inter: its style's text style (DIMTXSTY) says so, so a CAD redraw sets it in the same face.
    const inter = this.textStyles.get(textStyleName(INTER))?.handle;
    const dimStyles = [...this.dimStyles.values()].flatMap((d) => dimStyleRecord(d.name, this.next(), d.spec, inter));
    const blocks = [...this.blocks].map(([key, b]) => ({ ...b, fields: this.attributes.has(key) }));
    const pairs = (list: string[]) => list.map((v, i) => (i % 2 === 0 ? v.padStart(3) : v)).join('\n');
    const text = skeleton
      .replace(/^999\n[^\n]*\n/, () => `999\n${escapeDxfText(comment.replace(/\n/g, ' '))}\n`)
      .replace(/\$INSUNITS\n\s*70\n\d+/, `$INSUNITS\n 70\n${insunits}`)
      .replace('{{LTYPES}}\n', ltypes.length ? `${pairs(ltypes)}\n` : '')
      .replace('{{LAYERS}}\n', layers.length ? `${pairs(layers)}\n` : '')
      .replace('{{STYLES}}\n', styles.length ? `${pairs(styles)}\n` : '')
      // The writer's own dimension styles, block records and blocks, each after the last record the skeleton has of its kind.
      .replace(DIMSTYLES_END, (end) => (dimStyles.length ? `${pairs(dimStyles)}\n${end}` : end))
      .replace(BLOCK_RECORDS_END, (end) => (blocks.length ? end.replace(/  0\nENDTAB$/, `${pairs(blocks.flatMap((b) => blockRecord(b.name, b.record)))}\n  0\nENDTAB`) : end))
      .replace(BLOCKS_END, (end) => (blocks.length ? end.replace(/  0\nENDSEC$/, `${pairs(blocks.flatMap((b) => blockBody(b.name, b.record, b.begin, b.end, b.entities, b.anonymous, b.fields)))}\n  0\nENDSEC`) : end))
      .replace('{{ENTITIES}}\n', this.out.length ? `${pairs(this.out)}\n` : '')
      .replace('{{HANDSEED}}', this.handle.toString(16).toUpperCase());
    return encodeDxfCp1252(text).bytes;
  }
}
