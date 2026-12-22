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
 *
 * A model's IFC may be held compressed in blocks (`@ifc-lite/parser`'s block store, for a large model). Read whole it
 * is inflated in one go, seconds on the page for the largest; so the page hands the worker the blocks as they are held,
 * and the worker inflates them with the parser's own reader (`sourceBytesFromTransferable`), the same bytes.
 */

import { sourceBytesFromTransferable, type IfcSourceBytes, type IfcSourceTransfer } from '@ifc-lite/parser';
import { zipSync, type Zippable } from 'fflate';

/** One file of the ZIP as it is written: its name in the archive and its bytes. */
export type ZipFile = [name: string, bytes: Uint8Array];

/** The ZIP to write: the files, in the order the archive lists them, and the issue's date (`YYYY-MM-DD`), which every file carries ({@link zipTime}). */
export interface IssueZip {
  files: ZipFile[];
  date: string;
}

/** What a file holds on the page: its bytes, or a model's IFC as the model holds it, resident or in blocks, read whole only where the ZIP is written. */
export type ZipContent = Uint8Array | IfcSourceBytes;

/** A model's IFC held compressed in blocks, as the parser describes it to a worker (`IfcSourceBytes.toTransferable`). */
export type BlockedSource = Extract<IfcSourceTransfer, { kind: 'blocked' }>;

/** What the worker is handed: each file's bytes, or a model's IFC as its compressed blocks, for the worker to inflate. */
export interface IssueZipRequest {
  files: [name: string, content: Uint8Array | BlockedSource][];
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

/** The ZIP of these files, the same bytes wherever it is made. */
export function zipIssueFiles({ files, date }: IssueZip): Uint8Array {
  const entries: Zippable = {};
  for (const [name, bytes] of files) entries[name] = bytes;
  return zipSync(entries, { mtime: zipTime(date) });
}

/** The files of a request as bytes: a model's blocks inflated by the parser's own reader, every other file as it came. */
export function inflatedFiles(request: IssueZipRequest): IssueZip {
  return {
    date: request.date,
    files: request.files.map(([name, content]): ZipFile => [name, 'kind' in content ? sourceBytesFromTransferable(content).materialize() : content]),
  };
}

/** What the worker answers once it is at work: the ZIP, or what stopped it, said to the page. */
export function answerZipRequest(request: IssueZipRequest): IssueZipReply {
  try {
    return { zip: zipIssueFiles(inflatedFiles(request)) };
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
