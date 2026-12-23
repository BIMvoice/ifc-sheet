/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The ZIP of an export that is no issue (the annotated IFC with its SVGs, a terrain with its imagery), written by the
 * issue's ZIP worker (`issue-zip-client.ts`: a worker that fails or never answers is given up and the page writes the
 * same ZIP). Its files are dated to the moment of the export. Where the ZIP cannot be written at all, by the worker or
 * by the page, what is thrown says so in one sentence, naming the file.
 */

import { resolve } from '@/i18n/registry';
import { zipOffThread, type PageZip } from './issue-zip-client';

export async function exportZip(name: string, files: PageZip['files']): Promise<Uint8Array> {
  try {
    return await zipOffThread({ files, date: new Date() });
  } catch (cause) {
    throw new Error(resolve('annotatedIfc.msg.failed', { model: name, reason: cause instanceof Error ? cause.message : String(cause) }), { cause });
  }
}
