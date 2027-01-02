/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * What the IFC itself lacks, as data (#105, moved here by #164): the model-side
 * counterpart of the set-side checks in the app's `check/findings.ts`. Each
 * finding says what is missing and which IfcSheet feature is weaker for it, so
 * a thin draft set is explained, not puzzling. A pure function of counts
 * (`ModelFacts`); `readiness-read.ts` counts them from parsed models.
 *
 * Also its own entry, `@bimvoice/ifcsheet/readiness`: it imports only the pure
 * number formatter, so the app's translation catalogues can spread the English and Romanian text without loading the
 * parser. The web app translates by the catalogue keys; the command line and the
 * MCP tool say it with {@link describeReadiness}, in English or Romanian.
 */

import type { NameLanguage } from './names.js';
import { sheetNumber } from './sheet-number.js';
import type { BoqMissing } from './boq-compute.js';
import { subReportParams, type SubReportCheck } from './sub-report-check.js';
import type { EstimatedAreas } from './room-estimates.js';
import { BYGGESAKSBIM_EN, BYGGESAKSBIM_RO, type ByggesaksbimKind } from './byggesaksbim/byggesaksbim-text.js';
import type { TitleBlockMisfit } from './title-block-print.js';

/** What the loaded models hold, counted once. "Elements" are the products that have geometry, rooms (IfcSpace) apart. */
export interface ModelFacts {
  storeys: number;
  spaces: number;
  elements: number;
  /** Whether the model can be drawn (`hasDrawableGeometry`); absent: not judged, as in the app's per-model counts. */
  drawable?: boolean;
  elementsWithoutStorey: number;
  elementsWithoutMaterial: number;
  elementsWithoutQuantities: number;
  /** GlobalIds carried by more than one entity, and the entities that share them. */
  duplicateGlobalIds: number;
  duplicatedEntities: number;
  /** The small elements the views are framed without because they lie far from the building (`framing.ts`), farthest first; absent: none were looked for. */
  farElements?: readonly FarElementFact[];
  /** The rooms whose area is measured from geometry because the model states none (`room-estimates.ts`); absent: none. */
  estimatedAreas?: EstimatedAreas;
}

/** A far-away element as a message names it: its label (Name, else class and GlobalId) and its distance from the building, metres. */
export interface FarElementFact {
  label: string;
  distance: number;
}

export type ReadinessKind = 'wallsBearingUnstated' | 'wallsNoneBearing' | 'noGeometry' | 'noStoreys' | 'noSpaces' | 'noMaterials' | 'noQuantities' | 'duplicateGlobalIds' | 'noStorey' | 'subReportDuplicates' | 'subReportGaps' | 'farElements' | 'estimatedAreas' | 'boqMissingQuantity' | 'ruralLevels' | 'ruralArea' | 'ruralAreaAtLeast' | 'titleBlockFit' | 'titleBlockMissing' | 'titleBlockLong' | ByggesaksbimKind;

export interface ReadinessFinding {
  kind: ReadinessKind;
  /** Catalogue keys: what is missing (`ready.<kind>`) and what is weaker because of it (`ready.<kind>.effect`). */
  key: `ready.${ReadinessKind}`;
  effectKey: `ready.${ReadinessKind}.effect`;
  params: Record<string, number | string>;
  /** The elements concerned, GlobalIds, when a finding names some (the ByggesaksBIM ones do: "go to" selects the first). Not part of the sentence. */
  guids?: readonly string[];
}

/** What the simplified permit project (PAC, Legea 169/2026 Anexa 3) covers of a model: its levels above ±0.00 and its built gross area (Sd). Measured only for a project in the rural PAC mode (`rural-scope.ts`). */
export interface RuralScope {
  /** The storeys whose floor is at or above ±0.00. */
  levels: number;
  /** Sd, m²; null when no storey gave an outline. */
  sd: number | null;
  /** Sd is a lower bound: some elements gave no outline. */
  sdAtLeast: boolean;
}

/** The most levels above ground Anexa 3 covers: P + M. */
export const RURAL_MAX_LEVELS = 2;
/** The most built gross area, m², Anexa 3 covers. */
export const RURAL_MAX_SD = 150;

/** The findings that are warnings: they say something is not as recommended, and do not make a project not ready. */
export const WARNING_KINDS: ReadonlySet<ReadinessKind> = new Set<ReadinessKind>(['titleBlockLong']);

/** A title block finding as a readiness finding: a value cut short, an ISO 7200 field left empty, or one longer than the standard recommends. */
function titleBlockFinding(m: TitleBlockMisfit): ReadinessFinding {
  if (m.kind === 'missing') return finding('titleBlockMissing', { field: m.field, sheet: m.sheet });
  if (m.kind === 'long') return finding('titleBlockLong', { field: m.field, sheet: m.sheet, chars: m.chars ?? 0, max: m.max ?? 0 });
  return finding('titleBlockFit', { field: m.field, sheet: m.sheet });
}

const finding = (kind: ReadinessKind, params: Record<string, number | string>): ReadinessFinding => ({ kind, key: `ready.${kind}`, effectKey: `ready.${kind}.effect`, params });

/**
 * The findings, in the order the draft set depends on them: levels first (a plan per level),
 * then rooms, then what the schedules read. An empty model (no element, no room) has nothing to report.
 * `subReports` are the checks of the schedules that are split into parts (`checkSubReports`): a duplicated or
 * missing element is said after the model's own findings, one pair of findings per split schedule.
 * `boq` is what the bill of quantities could not state (`boqMissing`, #75): the elements missing a quantity an article takes, said after those.
 * `titleBlock` are the title block values that do not fit their cell on a sheet (`titleBlockMisfits`).
 * `rural` is what the model is measured to be against the simplified PAC (only for a project in that mode): what lies outside it.
 */
export function modelReadiness(f: ModelFacts, subReports: readonly SubReportCheck[] = [], boq?: BoqMissing, titleBlock: readonly TitleBlockMisfit[] = [], rural?: RuralScope): ReadinessFinding[] {
  // A value cut short on a sheet is the project's, not the model's: said even when the model is empty.
  const cut = titleBlock.map(titleBlockFinding);
  // A model with nothing to draw is not ready, whatever else it holds (#604): `build` refuses it by the same rule.
  const out: ReadinessFinding[] = f.drawable === false ? [finding('noGeometry', {})] : [];
  if (f.elements === 0 && f.spaces === 0 && f.storeys === 0) return [...out, ...cut];
  if (f.storeys === 0) out.push(finding('noStoreys', {}));
  if (f.spaces === 0) out.push(finding('noSpaces', {}));
  if (f.elements > 0) {
    if (f.elementsWithoutStorey > 0) out.push(finding('noStorey', { count: f.elementsWithoutStorey, total: f.elements }));
    if (f.elementsWithoutMaterial > 0) out.push(finding('noMaterials', { count: f.elementsWithoutMaterial, total: f.elements }));
    if (f.elementsWithoutQuantities > 0) out.push(finding('noQuantities', { count: f.elementsWithoutQuantities, total: f.elements }));
  }
  if (f.duplicateGlobalIds > 0) out.push(finding('duplicateGlobalIds', { count: f.duplicateGlobalIds, entities: f.duplicatedEntities }));
  if (f.farElements && f.farElements.length > 0) out.push(finding('farElements', farElementParams(f.farElements)));
  if (f.estimatedAreas && f.estimatedAreas.count > 0) out.push(finding('estimatedAreas', estimatedAreaParams(f.estimatedAreas)));
  for (const c of subReports) {
    if (c.duplicates.length > 0) out.push(finding('subReportDuplicates', subReportParams(c.duplicates, c.parent.name)));
    if (c.gaps.length > 0) out.push(finding('subReportGaps', subReportParams(c.gaps, c.parent.name)));
  }
  if (boq && boq.elements > 0) out.push(finding('boqMissingQuantity', { count: boq.elements, articles: boq.articles, list: boq.list }));
  if (rural) out.push(...ruralReadiness(rural));
  return [...out, ...cut];
}

/** What the walls of the models drawn together say of LoadBearing (`wall-bearing.ts`). */
export interface WallBearing {
  walls: number;
  /** Stated TRUE. */
  bearing: number;
  /** Stating nothing. */
  silent: number;
}

/** What a structural plan is weaker for: no wall is stated load-bearing, so it draws every wall that says nothing, or, where all are stated FALSE, none. */
export function structuralReadiness({ walls, bearing, silent }: WallBearing): ReadinessFinding[] {
  if (walls === 0 || bearing > 0) return [];
  return [silent > 0 ? finding('wallsBearingUnstated', { count: silent, total: walls }) : finding('wallsNoneBearing', { total: walls })];
}

/** What is outside Anexa 3's scope: more than P + M above ±0.00, a built gross area over 150 m² (said "at least" when it is a lower bound). A warning, never a block. */
export function ruralReadiness(r: RuralScope): ReadinessFinding[] {
  const out: ReadinessFinding[] = [];
  if (r.levels > RURAL_MAX_LEVELS) out.push(finding('ruralLevels', { count: r.levels }));
  if (r.sd !== null && r.sd > RURAL_MAX_SD) out.push(finding(r.sdAtLeast ? 'ruralAreaAtLeast' : 'ruralArea', { area: Math.round(r.sd * 10) / 10, max: RURAL_MAX_SD }));
  return out;
}

/** How many far elements the sentence names; the rest are counted. */
const NAMED_FAR_ELEMENTS = 8;

const metres = (m: number): string => `${m >= 10 ? Math.round(m) : Math.round(m * 10) / 10} m`;

/** The parameters of the far-element finding: the count, the farthest distance and each element named with its distance. */
function farElementParams(elements: readonly FarElementFact[]): Record<string, number | string> {
  const named = elements.slice(0, NAMED_FAR_ELEMENTS).map((e) => `'${e.label}' (${metres(e.distance)})`);
  const rest = elements.length - named.length;
  return {
    count: elements.length,
    distance: metres(Math.max(...elements.map((e) => e.distance))),
    list: named.join(', ') + (rest > 0 ? `, … +${rest}` : ''),
  };
}

/** How many estimated rooms the sentence names; the rest are counted. */
const NAMED_ESTIMATED_ROOMS = 8;

/**
 * The parameters of the estimated-areas finding: the count, the area they add to Au (m², one decimal) and its share of Au
 * (per cent, whole), the rooms named, and the first one's GlobalId (what "Go to" opens). Numbers stay numbers: a surface writes them in its language.
 */
function estimatedAreaParams(e: EstimatedAreas): Record<string, number | string> {
  const named = e.rooms.slice(0, NAMED_ESTIMATED_ROOMS).map((r) => `'${r.number ? `${r.number} ` : ''}${r.name}'`);
  const rest = e.rooms.length - named.length;
  return {
    count: e.count, area: Math.round(e.area * 10) / 10, share: Math.round(e.share),
    list: named.join(', ') + (rest > 0 ? `, … +${rest}` : ''), first: e.rooms[0].id,
  };
}

/** The English of every finding's two sentences, by catalogue key; the app's English catalogue spreads this, so it is the one copy. */
export const READINESS_EN = {
  'ready.noGeometry': 'The model has no geometry to draw.',
  'ready.noGeometry.effect': 'No drawing set can be laid out (there is nothing to measure the sheets on), and the schedules that read areas and quantities from geometry stay empty.',
  'ready.noStoreys': 'The model has no building storeys.',
  'ready.noStoreys.effect': 'The set starts with one floor plan, cut at mid-height (one is made per storey), and sections get no level marks.',
  'ready.noSpaces': 'The model has no rooms (IfcSpace).',
  'ready.noSpaces.effect': 'TAGALL has no rooms to label, so room labels and the check for unlabelled rooms have nothing to work on.',
  'ready.noStorey': '{count} of {total} elements are on no storey.',
  'ready.noStorey.effect': 'The joinery schedule shows a dash in their Level column, and a label\'s Storey field stays empty.',
  'ready.noMaterials': '{count} of {total} elements have no material.',
  'ready.noMaterials.effect': 'The material takeoff leaves them out, and a label\'s Material field stays empty.',
  'ready.noQuantities': '{count} of {total} elements have no quantity set (Qto).',
  'ready.noQuantities.effect': 'The material takeoff has no volume or area for them.',
  'ready.duplicateGlobalIds': '{count} GlobalIds are shared by {entities} entities.',
  'ready.duplicateGlobalIds.effect': 'A tag or label finds its element by GlobalId, so it can point at the wrong one of those that share it.',
  'ready.subReportDuplicates': 'In "{schedule}", more than one part lists the same type or element ({parts}). Types: {types}, elements: {count}: {list}.',
  'ready.subReportDuplicates.effect': 'They are counted twice when the parts are added up, and drawn on two sheets.',
  'ready.subReportGaps': 'In "{schedule}", some elements are in no part. Types: {types}, elements: {count}: {list}.',
  'ready.farElements': '{count} elements lie up to {distance} from the building: {list}.',
  'ready.farElements.effect': 'Views are framed without them, so the scale and the paper suit the building. They stay in the model, the schedules and the quantities, and are drawn where they fall inside the frame. The project setting "include far-away elements in framing" (--include-far-elements on the command line) frames them again.',
  'ready.boqMissingQuantity': '{count} elements lack a quantity that an article of the bill of quantities takes: {list}.',
  'ready.boqMissingQuantity.effect': 'The bill of quantities leaves them out of those articles\' totals. They are not counted as zero: the articles\' quantities are short by what these elements hold.',
  'ready.estimatedAreas': 'Au includes {count} rooms whose area the model doesn\'t state; they are measured from geometry (≈ {area} m², {share} % of Au) and may be wrong under sloped ceilings: {list}.',
  'ready.estimatedAreas.effect': 'The room and area schedule and the urban sheet count them and mark them. State NetFloorArea (Qto_SpaceBaseQuantities) on these rooms and Au is exact.',
  'ready.wallsBearingUnstated': 'No wall is stated load-bearing: {count} of {total} walls have no LoadBearing (Pset_WallCommon).',
  'ready.wallsBearingUnstated.effect': 'The structural plans draw all of those walls, partitions too. State LoadBearing TRUE on the bearing walls and only they are drawn.',
  'ready.wallsNoneBearing': 'Walls: {total}, every one stated not load-bearing (LoadBearing FALSE in Pset_WallCommon).',
  'ready.wallsNoneBearing.effect': 'The structural plans draw no wall, and can come out empty. Many programs write FALSE when nothing was chosen: state TRUE on the bearing walls.',
  'ready.ruralLevels': 'The model has {count} levels above ground; the simplified PAC (Anexa 3) covers at most ground floor + attic.',
  'ready.ruralLevels.effect': 'The model is outside what the simplified PAC covers. The set is still made.',
  'ready.ruralArea': 'The model\'s built gross area (Sd) is {area} m²; the simplified PAC (Anexa 3) covers at most {max} m².',
  'ready.ruralArea.effect': 'The model is outside what the simplified PAC covers. The set is still made, on a larger paper where the drawing needs it.',
  'ready.ruralAreaAtLeast': 'The model\'s built gross area (Sd) is at least {area} m² (some elements gave no outline); the simplified PAC (Anexa 3) covers at most {max} m².',
  'ready.ruralAreaAtLeast.effect': 'The model is outside what the simplified PAC covers. The set is still made, on a larger paper where the drawing needs it.',
  'ready.titleBlockFit': 'Title block: {field} does not fit its cell on {sheet}; shorten it or use an abbreviation.',
  'ready.titleBlockFit.effect': 'The printed value is cut short with an ellipsis, so part of it is missing on the sheet.',
  'ready.titleBlockMissing': 'Title block: {field} is empty on {sheet}; ISO 7200 makes it mandatory.',
  'ready.titleBlockMissing.effect': 'The cell prints empty, so the title block lacks a field the standard requires. Fill it in the project\'s title block fields.',
  'ready.titleBlockLong': 'Warning, title block: {field} on {sheet} has {chars} characters; ISO 7200 recommends at most {max}.',
  'ready.titleBlockLong.effect': 'The standard only recommends the length. The value is printed as it is, shrunk or wrapped to its cell.',
  'ready.subReportGaps.effect': 'The parts do not add up to the schedule: those doors and windows are on no sheet.',
  // The ByggesaksBIM (Norway) check, which a project opts into (`byggesaksbim/`).
  ...BYGGESAKSBIM_EN,
} as const;

/** The same findings in Romanian (terms: `apps/viewer/src/i18n/ro-glossary.md`); the app's Romanian catalogue spreads this, so it is the one copy, and `ifcsheet check --locale ro` prints it. */
export const READINESS_RO: Record<keyof typeof READINESS_EN, string> = {
  'ready.noGeometry': 'Modelul nu are geometrie de desenat.',
  'ready.noGeometry.effect': 'Nu se poate alcătui niciun set de planșe (nu există ce măsura pentru așezarea foilor), iar listele care citesc suprafețe și cantități din geometrie rămân goale.',
  'ready.noStoreys': 'Modelul nu are niveluri de clădire.',
  'ready.noStoreys.effect': 'Setul pornește cu un singur plan, secționat la mijlocul înălțimii (se face unul pe nivel), iar secțiunile nu primesc cote de nivel.',
  'ready.noSpaces': 'Modelul nu are încăperi (IfcSpace).',
  'ready.noSpaces.effect': 'TAGALL nu are încăperi de etichetat, deci etichetele de încăperi și verificarea încăperilor fără etichetă nu au pe ce lucra.',
  'ready.noStorey': 'Elemente fără nivel: {count} din {total}.',
  'ready.noStorey.effect': 'Tabelul de tâmplărie arată o liniuță în coloana Nivel pentru ele, iar câmpul Nivel al unei etichete rămâne gol.',
  'ready.noMaterials': 'Elemente fără material: {count} din {total}.',
  'ready.noMaterials.effect': 'Extrasul de materiale le lasă deoparte, iar câmpul Material al unei etichete rămâne gol.',
  'ready.noQuantities': 'Elemente fără set de cantități (Qto): {count} din {total}.',
  'ready.noQuantities.effect': 'Extrasul de materiale nu are volum sau arie pentru ele.',
  'ready.duplicateGlobalIds': 'GlobalId-uri duplicate: {count}; entități care le partajează: {entities}.',
  'ready.duplicateGlobalIds.effect': 'O etichetă își găsește elementul după GlobalId, deci poate arăta spre un element greșit dintre cele care îl partajează.',
  'ready.subReportDuplicates': 'În „{schedule}”, mai multe părți conțin același tip sau element ({parts}). Tipuri: {types}, elemente: {count}: {list}.',
  'ready.subReportDuplicates.effect': 'Sunt numărate de două ori când părțile se adună și desenate pe două planșe.',
  'ready.subReportGaps': 'În „{schedule}”, unele elemente nu sunt în nicio parte. Tipuri: {types}, elemente: {count}: {list}.',
  'ready.farElements': '{count} elemente se află la până la {distance} de clădire: {list}.',
  'ready.farElements.effect': 'Vederile sunt încadrate fără ele, astfel încât scara și formatul hârtiei se potrivesc clădirii. Ele rămân în model, în tabele și în cantități și sunt desenate acolo unde cad în cadru. Setarea proiectului „Include elementele îndepărtate la încadrare” le încadrează din nou.',
  'ready.boqMissingQuantity': '{count} elemente nu au o cantitate pe care o ia un articol din antemăsurătoare: {list}.',
  'ready.boqMissingQuantity.effect': 'Antemăsurătoarea le lasă în afara totalurilor acelor articole. Nu sunt numărate ca zero: cantitățile articolelor sunt mai mici cu cât dețin aceste elemente.',
  'ready.estimatedAreas': 'Au include {count} încăperi a căror arie nu este dată de model; sunt măsurate din geometrie (≈ {area} m², {share} % din Au) și pot fi greșite sub plafoane înclinate: {list}.',
  'ready.estimatedAreas.effect': 'Tabelul de încăperi și arii și foaia de indicatori urbanistici le numără și le marchează. Dați NetFloorArea (Qto_SpaceBaseQuantities) acestor încăperi și Au devine exactă.',
  'ready.wallsBearingUnstated': 'Niciun perete nu este declarat portant: {count} din {total} nu au LoadBearing (Pset_WallCommon).',
  'ready.wallsBearingUnstated.effect': 'Planurile de structură desenează toți acești pereți, inclusiv pe cei despărțitori. Puneți LoadBearing TRUE pe pereții portanți și se desenează doar ei.',
  'ready.wallsNoneBearing': 'Pereți: {total}, toți declarați neportanți (LoadBearing FALSE în Pset_WallCommon).',
  'ready.wallsNoneBearing.effect': 'Planurile de structură nu desenează niciun perete și pot ieși goale. Multe programe scriu FALSE când nu s-a ales nimic: puneți TRUE pe pereții portanți.',
  'ready.ruralLevels': 'Modelul are {count} niveluri deasupra terenului; PAC simplificat (Anexa 3) acoperă cel mult parter + mansardă.',
  'ready.ruralLevels.effect': 'Modelul depășește ce acoperă PAC simplificat. Setul se face oricum.',
  'ready.ruralArea': 'Suprafața construită desfășurată a modelului (Sd) este {area} m²; PAC simplificat (Anexa 3) acoperă cel mult {max} m².',
  'ready.ruralArea.effect': 'Modelul depășește ce acoperă PAC simplificat. Setul se face oricum, pe o hârtie mai mare unde desenul o cere.',
  'ready.ruralAreaAtLeast': 'Suprafața construită desfășurată a modelului (Sd) este de cel puțin {area} m² (unele elemente nu au dat contur); PAC simplificat (Anexa 3) acoperă cel mult {max} m².',
  'ready.ruralAreaAtLeast.effect': 'Modelul depășește ce acoperă PAC simplificat. Setul se face oricum, pe o hârtie mai mare unde desenul o cere.',
  'ready.titleBlockFit': 'Cartuș: {field} nu încape în căsuța sa pe {sheet}; scurtați valoarea sau folosiți o abreviere.',
  'ready.titleBlockFit.effect': 'Valoarea tipărită este tăiată cu puncte de suspensie, deci o parte lipsește de pe planșă.',
  'ready.titleBlockMissing': 'Cartuș: {field} este gol pe {sheet}; ISO 7200 îl cere obligatoriu.',
  'ready.titleBlockMissing.effect': 'Căsuța se tipărește goală, deci cartușului îi lipsește un câmp pe care standardul îl cere. Completați-l în câmpurile cartușului proiectului.',
  'ready.titleBlockLong': 'Avertisment, cartuș: {field} pe {sheet} are {chars} caractere; ISO 7200 recomandă cel mult {max}.',
  'ready.titleBlockLong.effect': 'Standardul doar recomandă lungimea. Valoarea se tipărește ca atare, micșorată sau pe două rânduri în căsuța ei.',
  'ready.subReportGaps.effect': 'Părțile nu se adună la tabelul întreg: acele uși și ferestre nu sunt pe nicio planșă.',
  // The ByggesaksBIM (Norway) check, which a project opts into (`byggesaksbim/`).
  ...BYGGESAKSBIM_RO,
};

/** A finding in `language` (English unless asked): what is missing, and what is weaker for it. */
export function describeReadiness(f: ReadinessFinding, language: NameLanguage = 'en'): { missing: string; effect: string } {
  const words: Record<keyof typeof READINESS_EN, string> = language === 'ro' ? READINESS_RO : READINESS_EN;
  // English keeps the figures as the engine holds them; Romanian writes a fractional one with the sheet's comma (the one formatter).
  const written = (value: number | string): string => (language === 'ro' && typeof value === 'number' && !Number.isInteger(value) ? sheetNumber('ro', value, 1, { trim: true }) : String(value));
  const say = (text: string) => text.replace(/\{(\w+)\}/g, (whole, name: string) => (name in f.params ? written(f.params[name]) : whole));
  return { missing: say(words[f.key]), effect: say(words[f.effectKey]) };
}
