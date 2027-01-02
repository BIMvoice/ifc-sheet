/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { MeshData } from '@ifc-lite/geometry';
import { defaultWindowSpec } from '@ifc-lite/create';
import { beforeAll, describe, expect, it } from 'vitest';
import { openModel, type OpenedModel } from './headless.js';
import { typeEntryId } from './joinery-type-config.js';
import { joineryScheduleData, type ScheduleData } from './joinery-schedule.js';
import { measuredSill, sillsOf } from './joinery-sill.js';
import { cellTextOf } from './joinery-schedule-layout.js';
import { joineryLabelsOf, joinerySayFor } from './joinery-words.js';
import { DEFAULT_JOINERY_MAPPING } from './joinery-mapping.js';
import { scheduleModelsOf } from './schedule-models.js';

/**
 * The sill row of the window schedule: a dash stood beside windows the section on the next sheet shows 0.80 above the floor. The expected
 * heights of AC20-FZK-Haus are those of the placements in its file: of nine equal windows on the ground floor two stand at 0.95
 * and seven at 0.80, the two round ones at 0.80 above the attic's floor.
 */

const FZK = fileURLToPath(new URL('../../../apps/viewer/src/test/__fixtures__/AC20-FZK-Haus.ifc', import.meta.url));
const WASM = fileURLToPath(new URL('../../wasm/pkg/ifc-lite_bg.wasm', import.meta.url));
const missing = !existsSync(FZK) ? 'AC20-FZK-Haus.ifc not found' : !existsSync(WASM) ? 'wasm bundle not built: run `pnpm build:wasm:fetch`' : null;
const PROJECT = { joineryTypes: [], joineryMapping: DEFAULT_JOINERY_MAPPING };
const body = (...heights: number[]) => [{ positions: new Float32Array(heights.flatMap((y) => [0, y, 0])) }] as unknown as MeshData[];

describe('the sill a window is measured at', () => {
  it('is its lowest point above the floor of its storey', () => {
    expect(measuredSill(body(3.6, 4.8), 2.7)).toBe(0.9);
    expect(measuredSill(body(2.7, 4.8), 2.7)).toBe(0);
  });
  it('is not said for a body below the floor, or without a floor or a body', () => {
    expect(measuredSill(body(1, 2), 2.7)).toBeUndefined();
    expect(measuredSill(body(1, 2), null)).toBeUndefined();
    expect(measuredSill(undefined, 0)).toBeUndefined();
  });
  it('lists the heights of a type, and says they vary when some are not known or there are too many', () => {
    expect(sillsOf([{ sill: 0.95 }, { sill: 0.8 }, { sill: 0.95 }])).toEqual([0.8, 0.95]);
    expect(sillsOf([{ sill: 0.8 }, {}])).toBe('varies');
    expect(sillsOf([1, 2, 3, 4].map((sill) => ({ sill })))).toBe('varies');
    expect(sillsOf([{}])).toEqual([]);
  });
});

describe.skipIf(missing !== null)('the window schedule of AC20-FZK-Haus', () => {
  let model: OpenedModel;
  beforeAll(async () => { model = await openModel(new Uint8Array(readFileSync(FZK))); }, 120_000);
  const windows = (source: Parameters<typeof scheduleModelsOf>[0]): ScheduleData => joineryScheduleData(scheduleModelsOf(source), PROJECT, 'window');
  const sills = (data: ScheduleData) => data.entries.map((e) => [e.total, sillsOf(e.occurrences)]).sort((a, b) => Number(b[0]) - Number(a[0]));

  it('has the sills the model draws', () => {
    expect(sills(windows(model))).toEqual([[9, [0.8, 0.95]], [2, [0.8]]]);
  });

  it('prints them marked as measured, and a sill somebody typed as it was typed', () => {
    const data = windows(model), labels = joineryLabelsOf(joinerySayFor('en'), 'en', '');
    const nine = data.entries.find((e) => e.total === 9)!, two = data.entries.find((e) => e.total === 2)!;
    expect(cellTextOf(data, labels, nine, 'sill')).toBe('≈ 800 / 950');
    expect(cellTextOf(data, labels, two, 'sill')).toBe('≈ 800');
    const spec = { ...defaultWindowSpec('W'), id: typeEntryId('T'), sillHeight: 0.9 };
    expect(cellTextOf(data, labels, { ...two, spec }, 'sill')).toBe('≈ 800');
    expect(cellTextOf(data, labels, { ...two, spec: { ...spec, sillTyped: true } }, 'sill')).toBe('900');
    expect(cellTextOf(data, labels, { ...nine, occurrences: [] }, 'sill')).toBe('—');
  });

  it('has the same sills when the meshes are moved as a model far from the origin is', () => {
    const shift = { x: 0, y: 400, z: 0 };
    const meshes = model.meshes.map((m) => ({ ...m, origin: [m.origin?.[0] ?? 0, (m.origin?.[1] ?? 0) - shift.y, m.origin?.[2] ?? 0] as [number, number, number] }));
    expect(sills(windows({ dataStore: model.dataStore, meshes, coordinateInfo: { ...model.coordinateInfo!, originShift: shift } }))).toEqual([[9, [0.8, 0.95]], [2, [0.8]]]);
  });
});
