/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
/**
 * The rules behind the "What's new" log: which merged pull requests a user
 * would notice, and which of four categories each one goes under. Pure
 * functions, no network, so `whats-new.test.mjs` can check them on real pull
 * request shapes. `scripts/generate-whats-new.mjs` fetches the pull requests.
 *
 * A PR input is `{ number, title, mergedAt, author, labels: string[], files: string[] }`.
 *
 * EXCLUDE (the log is for what a user can see):
 *   1. The author is a bot (Dependabot), or the title starts "Bump " / "build(deps)".
 *   2. Every changed file is outside the product: tests, CI and scripts,
 *      documentation and notes, changesets, lock files. A pull request that
 *      changes no file we know of is kept (the file list is capped by `gh`).
 *   A PR that touches at least one product file (source that is not a test,
 *   under apps/viewer, packages, rust or api) stays, whatever else it touches.
 *
 * CATEGORY, first rule that matches:
 *   1. Fixed:      the label `bug`, or a title that says something stopped going wrong
 *                  ("no longer", "instead of", "not ... but", "fixes", "crash", "stall",
 *                  "stray", "wrong", "overlap", "missing", "lost").
 *   2. Engine/CLI: the title names the command line, MCP or an engine API, or every
 *                  product file is under packages/mcp, packages/cli or packages/ifcsheet/src/cli*.
 *   3. New:        the pull request adds or changes words on screen (a file under
 *                  apps/viewer/src/i18n/catalogues/), which is what a new button, panel or
 *                  setting needs.
 *   4. Drawings:   a product file is under packages/drawing-2d, packages/ifcsheet (not cli),
 *                  or the app's drafting and sheet code: the drawing itself changed.
 *   5. New:        everything else.
 *
 * TITLE: the pull request's title without its internal "(#12)" tail, unless TITLE_OVERRIDES
 * holds one for its number (a merged title that named a test model which is not public).
 */

export const CATEGORIES = ['New', 'Fixed', 'Drawings', 'Engine/CLI'];

const BOT = /(^|\/)(dependabot|github-actions)(\[bot\])?$|\[bot\]$/i;
const BUMP_TITLE = /^(bump |build\(deps|chore\(deps)/i;

const NOT_PRODUCT = [
  /(^|\/)[^/]*\.(test|spec)\.[cm]?[jt]sx?$/,
  /(^|\/)__(tests|fixtures|snapshots)__\//,
  /(^|\/)(tests|test-support|e2e)\//,
  /^\.github\//,
  /^scripts\//,
  /^\.changeset\//,
  /^docs\//,
  /^apps\/docs\//,
  /^tools\//,
  /^examples\//,
  /(^|\/)(pnpm-lock\.yaml|Cargo\.lock|package-lock\.json)$/,
  /\.md$/,
  /^[^/]+$/, // a file in the repository root (configs, notes)
];

/** True when the file is part of what a user runs. */
export function isProductFile(path) {
  return !NOT_PRODUCT.some((re) => re.test(path)) && /^(apps|packages|rust|api)\//.test(path);
}

/** @returns {{ include: boolean, reason?: string }} */
export function shouldInclude(pr) {
  if (BOT.test(pr.author ?? '')) return { include: false, reason: 'bot' };
  if (BUMP_TITLE.test(pr.title)) return { include: false, reason: 'dependency bump' };
  if (pr.files.length > 0 && !pr.files.some(isProductFile)) return { include: false, reason: 'no product file' };
  return { include: true };
}

const FIXED_TITLE = /\b(no longer|instead of|fixes|fixed|crash(es)?|stall(s|ing)?|stray|wrong(ly)?|overlap(s|ping)?|missing|lost|not metres outside|not a flat)\b/i;
const ENGINE_TITLE = /\b(MCP|command line|CLI|ifcsheet build|ifcsheet_[a-z_]+)\b/;

const isCli = (path) => /^packages\/(mcp|cli)\//.test(path) || /^packages\/ifcsheet\/src\/cli/.test(path);
const isDrawing = (path) => /^packages\/(drawing-2d|ifcsheet)\//.test(path) || /^apps\/viewer\/src\/(drafting|project|components\/viewer\/(drafting|sheets|wall))\//.test(path);

/** @returns {'New' | 'Fixed' | 'Drawings' | 'Engine/CLI'} */
export function categorise(pr) {
  if (pr.labels.includes('bug') || FIXED_TITLE.test(pr.title)) return 'Fixed';
  const product = pr.files.filter(isProductFile);
  if (ENGINE_TITLE.test(pr.title) || (product.length > 0 && product.every(isCli))) return 'Engine/CLI';
  if (product.some((f) => /^apps\/viewer\/src\/i18n\/catalogues\/.*\.en\.ts$/.test(f))) return 'New';
  if (product.some((f) => isDrawing(f) && !isCli(f))) return 'Drawings';
  return 'New';
}

/** The ISO 8601 week of a date, as `2026-W50`, with the Monday it starts on. */
export function isoWeek(iso) {
  const d = new Date(iso);
  const day = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const dow = day.getUTCDay() || 7;
  const monday = new Date(day);
  monday.setUTCDate(day.getUTCDate() - (dow - 1));
  const thursday = new Date(day);
  thursday.setUTCDate(day.getUTCDate() + 4 - dow);
  const yearStart = Date.UTC(thursday.getUTCFullYear(), 0, 1);
  const week = Math.ceil(((thursday.getTime() - yearStart) / 86400000 + 1) / 7);
  return { week: `${thursday.getUTCFullYear()}-W${String(week).padStart(2, '0')}`, monday: monday.toISOString().slice(0, 10) };
}

/** A title as a reader sees it: the internal "(Refs #863)" / "(Fixes #12)" / "(#12)" tail removed. */
export function plainTitle(title) {
  return title.replace(/\s*\((?:(?:Refs|Fixes|Closes)\s+#\d+[^)]*|#\d+(?:\s*,\s*#\d+)*)\)\s*$/i, '').trim();
}

/**
 * The log's title for a merged pull request whose own title named a test model that is not public: the pull request
 * keeps its title, and the log describes the model instead of naming it.
 */
export const TITLE_OVERRIDES = Object.freeze({
  820: 'An elevation or section frame from ifcsheet build holds the ground it draws, so a section shows its roof and earth whole',
  825: "Walls, slabs and stairs a model files under its site but that stand inside the building are drawn in its plans, so a model's ground plan shows its walls and its windows sit in them",
});

/**
 * The committed rows: newest first, one per included pull request.
 * @returns {{ number: number, date: string, title: string, category: string }[]}
 */
export function buildChanges(prs, since, titles = TITLE_OVERRIDES) {
  return prs
    .filter((pr) => pr.mergedAt && pr.mergedAt.slice(0, 10) >= since && shouldInclude(pr).include)
    .map((pr) => ({ number: pr.number, date: pr.mergedAt.slice(0, 10), title: titles[pr.number] ?? plainTitle(pr.title), category: categorise(pr) }))
    .sort((a, b) => b.date.localeCompare(a.date) || b.number - a.number);
}

/** Rows grouped by ISO week, newest first; inside a week by category order, then newest. */
export function groupByWeek(changes) {
  const weeks = new Map();
  for (const c of changes) {
    const { week, monday } = isoWeek(c.date);
    if (!weeks.has(week)) weeks.set(week, { week, monday, items: [] });
    weeks.get(week).items.push(c);
  }
  return [...weeks.values()]
    .sort((a, b) => b.monday.localeCompare(a.monday))
    .map((w) => ({ ...w, items: [...w.items].sort((a, b) => CATEGORIES.indexOf(a.category) - CATEGORIES.indexOf(b.category) || b.number - a.number) }));
}
