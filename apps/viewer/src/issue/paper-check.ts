/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * What a measure or a test asks of the issue's `text` way (`capture.ts`, `paper: 'text'`) to know it wrote what React
 * writes in this very page: two texts compared, and what the capture found left where a measure reads it
 * (`tests/e2e/issue-pdf-measure.e2e.spec.ts`). An issue in the app asks for neither.
 */

/** The text with React's generated ids (`:r1:`, `«r1»`, `_r_1_`, by React version) each replaced by its order of first appearance. */
export function withoutGeneratedIds(text: string): string {
  const seen = new Map<string, string>();
  return text.replace(/:r[0-9a-z]+:|«r[0-9a-z]+»|_r_[0-9a-z]+_/g, (id) => {
    let name = seen.get(id);
    if (name === undefined) {
      name = `generated-id-${seen.size}`;
      seen.set(id, name);
    }
    return name;
  });
}

/** Where two texts of one sheet first differ. */
export interface TextDifference {
  /** The first character that is not the same, counted in the texts with React's generated ids normalised. */
  offset: number;
  /** How long each text is. */
  lengths: [text: number, react: number];
  /** What stands around that character in each. */
  text: string;
  react: string;
}

/** Where the text written without the page and the one read from React's paper first differ, generated ids apart; null when they are the same. */
export function textDifference(text: string, react: string, around = 80): TextDifference | null {
  if (text === react) return null;
  const a = withoutGeneratedIds(text);
  const b = withoutGeneratedIds(react);
  if (a === b) return null;
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  const from = Math.max(0, i - around / 2);
  return { offset: i, lengths: [a.length, b.length], text: a.slice(from, from + around), react: b.slice(from, from + around) };
}

/** What one capture did with the sheets it was asked to write as text. */
export interface PaperReport {
  /** How many sheets were asked for, and how many had their text written without the page. */
  sheets: number;
  written: number;
  /** The sheets drawn in slices instead, each with what the writer does not write. */
  sentBack: { sheet: string; reason: string }[];
  /** How many written sheets were also drawn by React and compared (`CaptureOptions.checkText`), and those that differ. */
  compared: number;
  different: { sheet: string; where: TextDifference | 'React did not draw it' }[];
}

type Page = { __ifcsheetPaperCheck?: boolean; __ifcsheetIssueTimeline?: boolean; __ifcsheetPaperReports?: PaperReport[] };

/** Whether the page asks every `text` capture to compare its texts with React's (`__ifcsheetPaperCheck` on the window, set by a measure). */
export const pageChecksText = (): boolean => (globalThis as Page).__ifcsheetPaperCheck === true;

/** Leaves the report where the measure reads it (`__ifcsheetPaperReports`), when a measure is listening: an issue in the app leaves nothing behind. */
export function leavePaperReport(report: PaperReport): void {
  const page = globalThis as Page;
  if (page.__ifcsheetIssueTimeline !== true && page.__ifcsheetPaperCheck !== true) return;
  (page.__ifcsheetPaperReports ??= []).push(report);
}
