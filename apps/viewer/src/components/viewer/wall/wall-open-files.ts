/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Opening the IFC files a person gave the Wall, by drop or by the file field: the start page and the page shown when
 * a model gave nothing to draw both send them down the one load path. Several IFC files (an architectural and a
 * structural model, say) open together as one set (#863): taking only the first lost the others.
 */

import { EVENT_LOAD_FILE } from '@/lib/tours/events';
import { MODEL_FILE_EXTENSIONS } from '@/services/supported-model-files';
import { EVENT_LOAD_FILES } from '../open-model-files-event';

/** The IFC family, taken from the one list of what the loader reads: the Wall offers nothing else. */
export const IFC_FILE_EXTENSIONS: readonly string[] = MODEL_FILE_EXTENSIONS.filter((ext) => ext.startsWith('.ifc'));
/** The same list as one line of text, for a message or a caption. */
export const IFC_FORMATS = IFC_FILE_EXTENSIONS.join(' ');

const isIfcFile = (file: File): boolean => IFC_FILE_EXTENSIONS.some((ext) => file.name.toLowerCase().endsWith(ext));

/**
 * Opens every IFC file among `files`. Returns the name of the first file when none of them is IFC, so the caller can
 * say which file was refused; `null` when files were opened or none were given.
 */
export function openIfcFiles(files: readonly File[]): string | null {
  if (files.length === 0) return null;
  const ifc = files.filter(isIfcFile);
  if (ifc.length === 0) return files[0].name;
  if (ifc.length === 1) window.dispatchEvent(new CustomEvent(EVENT_LOAD_FILE, { detail: ifc[0] }));
  else window.dispatchEvent(new CustomEvent(EVENT_LOAD_FILES, { detail: ifc }));
  return null;
}
