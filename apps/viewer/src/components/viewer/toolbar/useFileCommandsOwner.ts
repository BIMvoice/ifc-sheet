/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * However many `useFileCommands` callers are mounted (the ribbon, and the IfcSheet face over it), one of them owns
 * what the page may hold only once: the file inputs, the window listeners and the dialogs. The owner is the caller
 * that asks to be preferred while one is mounted, else the last one mounted.
 */

import { useLayoutEffect, useState, useSyncExternalStore } from 'react';

interface Caller { preferred: boolean }

const mounted: Caller[] = [];
const listeners = new Set<() => void>();

function owner(): Caller | undefined {
  for (let i = mounted.length - 1; i >= 0; i--) if (mounted[i].preferred) return mounted[i];
  return mounted.at(-1);
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

function notify(): void {
  for (const listener of listeners) listener();
}

/** True for the one mounted caller that owns the page-wide parts. */
export function useFileCommandsOwner(preferred: boolean): boolean {
  const [caller] = useState<Caller>(() => ({ preferred }));
  useLayoutEffect(() => {
    mounted.push(caller);
    notify();
    return () => {
      mounted.splice(mounted.indexOf(caller), 1);
      notify();
    };
  }, [caller]);
  return useSyncExternalStore(subscribe, () => owner() === caller);
}
