/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The page holds one pair of file inputs, however many `useFileCommands` callers are mounted (the ribbon, and the
 * IfcSheet face over it). The last one mounted renders them; when it goes, the one before takes them back.
 */

import { useLayoutEffect, useState, useSyncExternalStore } from 'react';

const mounted: symbol[] = [];
const listeners = new Set<() => void>();

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

function notify(): void {
  for (const listener of listeners) listener();
}

/** True for the one mounted caller that renders the file inputs. */
export function useFileInputsOwner(): boolean {
  const [id] = useState(() => Symbol('file-inputs'));
  useLayoutEffect(() => {
    mounted.push(id);
    notify();
    return () => {
      mounted.splice(mounted.indexOf(id), 1);
      notify();
    };
  }, [id]);
  return useSyncExternalStore(subscribe, () => mounted.at(-1) === id);
}
