/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The part of a drawing's card for the model's spatial structure (#933): its sites, buildings, storeys and spaces as the model names
 * them, each with a tick to show or hide it in this drawing, "Only this" to draw nothing else, and "New drawing from this container".
 * Branches with nothing in them are not offered. A container the model no longer has (after a reload from another export) is kept and
 * listed apart until the person lets it go; the drawing is never silently empty about it. Containers are known by GlobalId.
 */

import { useMemo, useState } from 'react';
import { FilePlus, Focus } from 'lucide-react';
import { containerShows } from '@bimvoice/ifcsheet';
import { useTranslation } from '@/i18n';
import { useViewerStore } from '@/store';
import { forgetContainers, isolateViewContainer, missingContainers, newViewFromContainer, setViewContainerShown, showAllContainers } from '@/project/view-container-actions';
import { containerNodeOf, containerTree, type ContainerEntry } from '@/project/view-containers';
import type { ProjectView } from '@/project/types';
import { HEADER_ICON_PILL, WALL_PILL } from './wall-type';
import { CardSection } from './CardSection';

/** The top bar's icon button (#931), so the two actions of a row sit beside its name. */
const ICON = `${HEADER_ICON_PILL.replace('px-1', 'px-1.5 py-1')} shrink-0`;
const DRAWN_ITSELF = new Set(['IFCSPACE', 'IFCSPATIALZONE', 'IFCEXTERNALSPATIALELEMENT']);

/** `onNewDrawing`: what the card does with the drawing made from a container (place it on the sheet). */
export function ContainersSection({ view, onNewDrawing }: { view: ProjectView; onNewDrawing?: (viewId: string, name: string) => void }) {
  const { t } = useTranslation();
  const models = useViewerStore((s) => s.models);
  const version = useViewerStore((s) => s.mutationVersion);
  const containers = view.graphics?.containers;
  // Spaces are collapsed under their storey until the person opens it.
  const [toggled, setToggled] = useState<ReadonlySet<string>>(new Set());
  const tree = useMemo(() => {
    void models; void version;
    return containerTree();
  }, [models, version]);
  const missing = useMemo(() => {
    void models; void version; void containers;
    return missingContainers(view.id);
  }, [view.id, containers, models, version]);
  const rows = useMemo(() => {
    const out: { entry: ContainerEntry; depth: number; shown: boolean; expandable: boolean; open: boolean }[] = [];
    const walk = (id: string, depth: number) => {
      const entry = tree.byId.get(id);
      if (!entry) return;
      const node = containerNodeOf(id);
      const expandable = entry.children.length > 0;
      const collapsedByDefault = entry.children.some((c) => DRAWN_ITSELF.has((tree.byId.get(c)?.type ?? '').toUpperCase()));
      const open = expandable && (collapsedByDefault ? toggled.has(id) : !toggled.has(id));
      out.push({ entry, depth, shown: !!node && containerShows(containers, node.chain), expandable, open });
      if (open) for (const child of entry.children) walk(child, depth + 1);
    };
    for (const root of tree.roots) walk(root, 0);
    return out;
  }, [tree, containers, toggled]);
  const only = containers?.only?.length ?? 0;
  const hidden = containers?.hidden?.length ?? 0;
  const summary = only > 0 ? t('wall.containers.summaryOnly', { count: only }) : hidden > 0 ? t('wall.containers.summaryHidden', { count: hidden }) : t('wall.containers.summaryAll');
  const limited = only + hidden > 0;
  return (
    <CardSection id="containers" title={t('wall.containers.title')} summary={summary} defaultOpen={limited || missing.length > 0} warn={missing.length > 0}>
      {rows.length === 0 ? <p className="m-0 mt-1 text-xs text-sky-200">{t('wall.containers.none')}</p> : (
        <>
          <p className="m-0 mt-1 text-xs text-sky-200">{t('wall.containers.hint')}</p>
          <ul aria-label={t('wall.containers.tree')} className="m-0 mt-2 max-h-72 list-none overflow-y-auto p-0">
            {rows.map(({ entry, depth, shown, expandable, open }) => (
              <li key={entry.globalId} className="flex items-center gap-1 py-0.5 text-sm text-sky-100" style={{ paddingLeft: `${depth * 12}px` }}>
                {expandable ? (
                  <button
                    type="button" aria-expanded={open} aria-label={entry.name} title={entry.name} className="w-4 shrink-0 border-0 bg-transparent p-0 text-xs text-sky-200"
                    onClick={() => setToggled((t0) => { const next = new Set(t0); if (next.has(entry.globalId)) next.delete(entry.globalId); else next.add(entry.globalId); return next; })}
                  >{open ? '▾' : '▸'}</button>
                ) : <span className="w-4 shrink-0" />}
                <label className="flex min-w-0 flex-1 items-center gap-2" title={entry.type}>
                  <input type="checkbox" checked={shown} aria-label={t('wall.containers.show', { name: entry.name })} onChange={(e) => setViewContainerShown(view.id, entry.globalId, e.target.checked)} />
                  <span className="min-w-0 truncate">{entry.name}</span>
                </label>
                <button type="button" aria-label={t('wall.containers.onlyLabel', { name: entry.name })} title={t('wall.containers.only')} className={ICON} onClick={() => isolateViewContainer(view.id, entry.globalId)}><Focus aria-hidden className="size-4" /></button>
                <button
                  type="button" aria-label={t('wall.containers.newDrawingLabel', { name: entry.name })} title={t('wall.containers.newDrawing')} className={ICON}
                  onClick={() => { const made = newViewFromContainer(view.id, entry.globalId); if (made) onNewDrawing?.(made, `${entry.name}`); }}
                ><FilePlus aria-hidden className="size-4" /></button>
              </li>
            ))}
          </ul>
        </>
      )}
      {limited ? <div className="mt-2"><button type="button" className={WALL_PILL} onClick={() => showAllContainers(view.id)}>{t('wall.containers.showAll')}</button></div> : null}
      {missing.length > 0 ? (
        <div className="mt-4">
          <p className="m-0 text-xs font-medium text-amber-300">{t('wall.containers.missing')}</p>
          <p className="m-0 mt-1 text-xs text-sky-200">{t('wall.containers.missingHint')}</p>
          <ul className="m-0 mt-1 list-none p-0">
            {missing.map((id) => (
              <li key={id} className="flex items-center justify-between gap-2 py-0.5 text-sm text-sky-100">
                <span className="min-w-0 truncate">{id}</span>
                <button type="button" aria-label={t('wall.containers.forgetLabel', { id })} className={WALL_PILL} onClick={() => forgetContainers(view.id, [id])}>{t('wall.containers.forget')}</button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </CardSection>
  );
}
