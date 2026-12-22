/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The ZIP an issue hands over (the handover package, the zipped SVG or DXF set), kept free of the page and of the rest
 * of the issue so a worker can load it alone (`issue-zip.worker.ts`; the page's side is `issue-zip-client.ts`).
 *
 * There is one way of writing it, here, and the page and the worker both use it: the files in the order given, each
 * deflated at fflate's default level, every one dated to the issue's date. fflate otherwise stamps each file with the
 * moment it was written, so two ZIPs of the same files differed; dated to the issue, the same files make the same
 * bytes, whichever side wrote them and whenever.
 */

import { zipSync, type Zippable } from 'fflate';

/** One file of the ZIP: its name in the archive and its bytes. */
export type ZipFile = [name: string, bytes: Uint8Array];

export interface IssueZipRequest {
  /** The files, in the order the archive lists them. */
  files: ZipFile[];
  /** The issue's date (`YYYY-MM-DD`): every file in the archive is dated to it ({@link zipTime}). */
  date: string;
}

/** What the worker says: that it has the files and is at work, then the ZIP or what went wrong. */
export type IssueZipReply = { started: true } | { zip: Uint8Array } | { error: string };

/**
 * The time every file of the ZIP carries: noon of the issue's date, read where the archive is opened (a ZIP holds a
 * local date and time, not an instant). Noon, as no clock change falls on it. A date a ZIP cannot hold (before 1980,
 * after 2099) or none at all is 1 January 1980, the first it can.
 */
export function zipTime(date: string): Date {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  const year = m ? Number(m[1]) : 0;
  return m && year >= 1980 && year <= 2099 ? new Date(year, Number(m[2]) - 1, Number(m[3]), 12) : new Date(1980, 0, 1, 12);
}

/** The ZIP of the request's files, the same bytes wherever it is made. */
export function zipIssueFiles({ files, date }: IssueZipRequest): Uint8Array {
  const entries: Zippable = {};
  for (const [name, bytes] of files) entries[name] = bytes;
  return zipSync(entries, { mtime: zipTime(date) });
}

/** What the worker answers once it is at work: the ZIP, or what stopped it, said to the page. */
export function answerZipRequest(request: IssueZipRequest): IssueZipReply {
  try {
    return { zip: zipIssueFiles(request) };
  } catch (err) {
    return { error: err instanceof Error ? err.message : String(err) };
  }
}

/** The worker as the page uses it; a test installs an in-process one. */
export interface IssueZipWorker {
  postMessage(message: IssueZipRequest, transfer: Transferable[]): void;
  onmessage: ((event: { data: IssueZipReply }) => void) | null;
  onerror: ((event: { message?: string }) => void) | null;
  terminate(): void;
}
