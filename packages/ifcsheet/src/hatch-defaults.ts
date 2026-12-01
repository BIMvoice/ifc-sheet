/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The scale and angle each built-in hatch pattern takes when it is chosen (#986): in the Hatch tool, in a material and in the
 * pattern change of a hatch already drawn. This table is the one place to tune them.
 *
 * A pattern is drawn in model space: one pattern unit is `HATCH_UNIT_M * scale` metres, so at 1:100 a unit at scale 1 is 1 mm on
 * paper and at 1:50 it is 2 mm. A 250 mm wall is 2.5 mm wide at 1:100 and 5 mm at 1:50, so the scales below are the size at which
 * a thin wall shows several repeats at both. A hatch already placed keeps its own scale and angle: only a choice reads this table.
 */

export interface HatchDefault {
  scale: number;
  angle: number;
}

/** What a pattern not in the table (an imported one, or BRICKCUT and CONCRETE as older projects saved them) takes: the old global default. */
export const HATCH_FALLBACK: Readonly<HatchDefault> = { scale: 1, angle: 0 };

/** Keyed by pattern name. */
export const HATCH_DEFAULTS: Readonly<Record<string, HatchDefault>> = {
  SOLID: { scale: 1, angle: 0 },
  LINES45: { scale: 0.4, angle: 0 },
  HORIZONTAL: { scale: 0.3, angle: 0 },
  CROSS: { scale: 0.4, angle: 0 },
  TILES: { scale: 0.3, angle: 0 },
  BRICK: { scale: 0.3, angle: 0 },
  BRICKCUT2: { scale: 1, angle: 0 },
  PARQUET: { scale: 0.3, angle: 0 },
  STEEL: { scale: 0.3, angle: 0 },
  CONCRETE2: { scale: 0.2, angle: 20 },
  INSULATION: { scale: 0.5, angle: 0 },
  EARTH: { scale: 0.5, angle: 0 },
  WOOD: { scale: 0.4, angle: 0 },
  GRAVEL: { scale: 0.4, angle: 0 },
};

/** The scale and angle a pattern takes when chosen. */
export function hatchDefaults(name: string): HatchDefault {
  return HATCH_DEFAULTS[name.trim().toUpperCase()] ?? HATCH_FALLBACK;
}

const same = (a: number, b: number): boolean => Math.abs(a - b) < 1e-9;

/**
 * The scale and angle for `next` when a hatch (or a tool, or a material) with `current` changes pattern from `from`: a value the user
 * set stays, one that is the old pattern's default (or the global 1 and 0 every hatch started with before each pattern had its own)
 * moves to the new pattern's default. A scale the user typed, other than those, is not touched.
 */
export function hatchAfterPatternChange(from: string, current: HatchDefault, next: string): HatchDefault {
  const old = hatchDefaults(from);
  const target = hatchDefaults(next);
  return {
    scale: same(current.scale, old.scale) || same(current.scale, HATCH_FALLBACK.scale) ? target.scale : current.scale,
    angle: same(current.angle, old.angle) || same(current.angle, HATCH_FALLBACK.angle) ? target.angle : current.angle,
  };
}
