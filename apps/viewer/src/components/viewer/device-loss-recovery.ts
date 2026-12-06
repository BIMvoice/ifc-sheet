/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import type { DeviceRecoveryResult } from '@ifc-lite/renderer';

export interface DeviceRecoverySource {
  recoverDevice(): Promise<DeviceRecoveryResult>;
}

export interface DeviceRecoveryCallbacks {
  recovered(result: Extract<DeviceRecoveryResult, { ok: true }>): void;
  failed(result: Extract<DeviceRecoveryResult, { ok: false }>): void;
}

/** Resolves when the scene has stopped loading, so a refused recovery can be retried. */
export type SettledWaiter = () => Promise<void>;

/** Waits at most this many times: a load that restarts must not hold recovery forever. */
const MAX_SETTLE_WAITS = 3;

const RETRYABLE = new Set(['device-init-failed', 'scene-restore-failed']);

/**
 * One immediate replacement-device attempt plus one delayed retry. A refusal
 * with 'scene-not-settled' (the device died mid-load) is temporary: the
 * attempt waits for `settled` and tries again instead of ending in "reload".
 * The caller
 * owns cancellation; cancelling suppresses UI/telemetry callbacks but cannot
 * abort browser requestAdapter/requestDevice promises already in flight.
 */
export function startDeviceLossRecovery(
  source: DeviceRecoverySource,
  callbacks: DeviceRecoveryCallbacks,
  delay: (ms: number) => Promise<void> = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  settled?: SettledWaiter,
): { promise: Promise<DeviceRecoveryResult>; cancel(): void } {
  let cancelled = false;
  const attempt = async (): Promise<DeviceRecoveryResult> => {
    try {
      return await source.recoverDevice();
    } catch (error) {
      // Renderer.recoverDevice() normally returns typed failures. Preserve the
      // UI contract even if a custom host or an unforeseen browser path rejects.
      return { ok: false, reason: 'device-init-failed', error };
    }
  };
  const promise = (async (): Promise<DeviceRecoveryResult> => {
    let result = await attempt();
    for (let waits = 0; settled && !cancelled && waits < MAX_SETTLE_WAITS &&
      !result.ok && result.reason === 'scene-not-settled'; waits++) {
      await settled();
      // The store can read settled while the renderer's finalize still runs:
      // pause so a second refusal does not retry back to back.
      if (waits > 0) await delay(500);
      if (!cancelled) result = await attempt();
    }
    if (!result.ok && RETRYABLE.has(result.reason)) {
      await delay(500);
      if (!cancelled) result = await attempt();
    }
    if (!cancelled) {
      if (result.ok) callbacks.recovered(result);
      else callbacks.failed(result);
    }
    return result;
  })();
  return { promise, cancel() { cancelled = true; } };
}
