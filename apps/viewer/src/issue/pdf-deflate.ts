/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The deflater of the issued PDF's page streams (`pdf-streams.ts`), kept free of jsPDF and of the page so a worker
 * can load it alone (`pdf-deflate.worker.ts`).
 *
 * A zlib stream's bytes depend on where it was fed: fflate deflates what it holds whenever a push fills its buffer.
 * So there is one way of feeding it, here, and the page and the worker both use it: `CHUNK` bytes a push, and what
 * is left over as the last one. The same bytes in give the same stream out on either side.
 */

import { Zlib } from 'fflate';

/** The bytes handed to the deflater at a time (the size its buffer is made for): one unit of work. */
export const CHUNK = 65536;

/** Feeds one zlib stream: `bytes` are the next of it, `final` ends it. Returns what the deflater wrote meanwhile. */
export type ZlibFeed = (bytes: Uint8Array, final: boolean) => Uint8Array;

function joined(parts: Uint8Array[]): Uint8Array {
  if (parts.length === 1) return parts[0];
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

/**
 * A zlib stream at the level jsPDF's own `zlibSync` call takes (no options). Bytes that do not end the stream come
 * in whole chunks (a multiple of `CHUNK`); the last ones are pushed chunk by chunk and what is left, even nothing,
 * ends the stream.
 */
export function zlibFeed(): ZlibFeed {
  let written: Uint8Array[] = [];
  const deflater = new Zlib((data) => { written.push(data); });
  return (bytes, final) => {
    if (!final && bytes.length % CHUNK !== 0) throw new Error('A page stream is fed in whole chunks until its last bytes.');
    let at = 0;
    for (; at + CHUNK <= bytes.length; at += CHUNK) deflater.push(bytes.subarray(at, at + CHUNK));
    if (final) deflater.push(bytes.subarray(at), true);
    const out = joined(written);
    written = [];
    return out;
  };
}

/** The next bytes of the stream the worker is deflating; `final` ends it, and the request after starts another. */
export interface DeflateRequest { bytes: Uint8Array; final: boolean }
export type DeflateReply = { data: Uint8Array } | { error: string };

/** What the worker does with its requests, one stream after another: each is answered with what it made the deflater write. */
export function deflateAnswers(): (request: DeflateRequest) => DeflateReply {
  let feed: ZlibFeed | null = null;
  return ({ bytes, final }) => {
    try {
      feed ??= zlibFeed();
      const data = feed(bytes, final);
      if (final) feed = null;
      return { data };
    } catch (err) {
      feed = null;
      return { error: err instanceof Error ? err.message : String(err) };
    }
  };
}

/** The worker as the page uses it; a test installs an in-process one. */
export interface DeflateWorker {
  postMessage(message: DeflateRequest, transfer?: Transferable[]): void;
  onmessage: ((event: { data: DeflateReply }) => void) | null;
  onerror: ((event: { message?: string }) => void) | null;
  terminate(): void;
}
