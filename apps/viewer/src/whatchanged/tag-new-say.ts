/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The words and the one click of "tag what the reload brought" (#991): the notice a reload ends with, and the same offer
 * in the What changed panel. Both call `tagFreshElements`, which tags the new elements of the last reload on the drawings
 * that already tag their kind, as one undo step, and says how many of each kind.
 */

import { toast } from '@/components/ui/toast';
import { resolve } from '@/i18n/registry';
import type { TranslationKey } from '@/i18n';
import { useWhatChanged } from './baseline';
import { TAGGED_KINDS, type TaggedKind } from './new-elements';
import { tagNewElements, tagNewOffer } from './tag-new';

const t = (key: string, params: Record<string, string | number> = {}) => resolve(`afterReload.${key}` as TranslationKey, params);

/** "2 rooms, 1 door": the kinds with a count, in the order rooms, doors, windows. */
export function kindList(counts: Record<TaggedKind, number>): string {
  return TAGGED_KINDS.filter((k) => counts[k] > 0).map((k) => t(k, { count: counts[k] })).join(', ');
}

/** What the new elements of the last reload could be tagged on, as words; null when there is nothing to offer. */
export function currentOffer(): { text: string } | null {
  const offer = tagNewOffer(useWhatChanged.getState().fresh);
  return offer ? { text: t('offer', { list: kindList(offer.counts) }) } : null;
}

/** Tag the new elements of the last reload; returns what to tell the person. One click, one undo step. */
export async function tagFreshElements(): Promise<string> {
  const fresh = useWhatChanged.getState().fresh;
  const offer = tagNewOffer(fresh);
  if (!offer) return t('nothing');
  try {
    const { placed } = await tagNewElements(fresh, offer);
    const list = kindList(placed);
    // What was offered is done: a second click would add nothing.
    useWhatChanged.setState({ fresh: [] });
    return list ? t('done', { list }) : t('nothing');
  } catch (err: unknown) {
    console.warn('[ifcsheet] the new elements could not be tagged', err);
    return t('failed', { reason: err instanceof Error ? err.message : String(err) });
  }
}

/** The notice after a reload: when it brought rooms, doors or windows that a drawing could tag, offer to tag them. Nothing otherwise. */
export function announceNewElements(): void {
  if (!currentOffer()) return;
  toast.infoLive(() => currentOffer()?.text ?? '', {
    label: () => t('tag'),
    onClick: () => { void tagFreshElements().then((said) => toast.info(said)); },
  });
}
