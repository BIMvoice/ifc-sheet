/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { ChevronRight, Pencil, X } from 'lucide-react';
import { Collapsible as CollapsibleRoot, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { setSectionOpen, useSectionChoice } from '../card-section-state';
import { useTranslation } from '@/i18n';
import { removeProjectItem, renameProjectItem } from '@/project/project-store';
import type { ViewportState as ViewportStateValue } from '@/project/viewport-state';
import { ViewportState } from '../ViewportState';
import { WALL_PILL } from '../wall-type';

/** The small pill button of a section's add row. */
export const action = WALL_PILL;
/** A schedule's CSV and XLSX in the list: small, quiet, shown on every row. */
export const EXPORT_BUTTON = 'rounded px-1.5 py-1 text-2xs font-medium uppercase tracking-wider text-sky-200 hover:bg-sky-400/20 hover:text-white disabled:opacity-50';

/** True where one section is a panel of its own (the top bar's Schedules, #923): it is always open there, whatever was chosen in the drawer. */
export const SectionAlwaysOpen = createContext(false);

interface DisclosureProps {
  /** Stable name of the section: its open or closed choice is kept under `drawer.<id>`. */
  id: string;
  title: ReactNode;
  /** Open until the user chooses, closed otherwise. */
  defaultOpen?: boolean;
  /** Keep the content mounted (hidden) while closed, so a draft survives. False for content that is costly to read. */
  keepMounted?: boolean;
  /** The section handles its own keys, as the panels it wraps did. */
  ownsKeys?: boolean;
  /** Read by assistive technology for the section element. */
  label?: string;
  children: ReactNode;
}

/**
 * One section of the project drawer as a disclosure (#945): a heading that is a button (`aria-expanded`) with a triangle, over
 * a panel. Every titled section uses it, so they look and key alike. Only a choice made by hand is kept (the card-section store,
 * so it comes back after the drawer is closed and after a reload); an untouched section follows `defaultOpen`.
 */
export function Disclosure({ id, title, defaultOpen = true, keepMounted = true, ownsKeys = false, label, children }: DisclosureProps) {
  const key = `drawer.${id}`;
  const open = useSectionChoice(key) ?? defaultOpen;
  if (useContext(SectionAlwaysOpen)) {
    return (
      <section className="border-t border-sky-300/10 px-4 py-3" aria-label={label} data-owns-keys={ownsKeys ? '' : undefined}>
        <h3 className="m-0 flex items-center gap-2 text-2xs font-medium uppercase tracking-widest text-cyan-400">{title}</h3>
        {children}
      </section>
    );
  }
  return (
    <CollapsibleRoot open={open} onOpenChange={(next) => setSectionOpen(key, next)} asChild>
      <section className="border-t border-sky-300/10 px-4 py-3" aria-label={label} data-owns-keys={ownsKeys ? '' : undefined} data-drawer-section={id}>
        <h3 className="m-0 font-normal">
          <CollapsibleTrigger data-owns-keys className="flex w-full items-center gap-2 rounded-md border-0 bg-transparent p-0 text-left text-2xs font-medium uppercase tracking-widest text-cyan-400">
            <ChevronRight aria-hidden className={`size-3.5 shrink-0 text-sky-200 transition-transform ${open ? 'rotate-90' : ''}`} />
            <span className="flex min-w-0 flex-1 items-center gap-2">{title}</span>
          </CollapsibleTrigger>
        </h3>
        <CollapsibleContent forceMount={keepMounted ? true : undefined} className="data-[state=closed]:hidden">{children}</CollapsibleContent>
      </section>
    </CollapsibleRoot>
  );
}

/** A titled list of rows with an optional add row, open by default. */
export function Group({ id, title, children, add }: { id: string; title: string; children: ReactNode; add?: ReactNode }) {
  return (
    <Disclosure id={id} title={title}>
      <ul className="m-0 mt-1.5 list-none p-0">{children}</ul>
      {add ? <div className="mt-2 flex flex-wrap gap-1.5">{add}</div> : null}
    </Disclosure>
  );
}

/** A section with a title that holds a form: closed until opened. */
export function Collapsible({ id, title, children, keepMounted }: { id: string; title: string; children: ReactNode; keepMounted?: boolean }) {
  return <Disclosure id={id} title={title} defaultOpen={false} keepMounted={keepMounted}>{children}</Disclosure>;
}

/** Visible on hover and on keyboard focus, like the cross: the small quiet buttons at the end of a row. */
const ROW_ICON = 'rounded p-1 text-sky-200 opacity-0 hover:bg-sky-400/20 group-hover:opacity-100 focus-visible:opacity-100';

/**
 * One row of a drawer list. A click opens it at once (the drawer closes with it, so a second click of a double-click would land on
 * what is under the drawer: rename is not a double-click). The pencil and F2 on the row's button open the name field instead; Enter
 * keeps the name, Escape leaves it as it was. The row owns its keys, so typing a name reaches no drawing tool.
 */
export function Row({ id, label, sub, state, onOpen, extra }: { id: string; label: string; sub?: string; state?: ViewportStateValue; onOpen: () => void; extra?: ReactNode }) {
  const { t } = useTranslation();
  const [editing, setEditing] = useState(false);
  const opener = useRef<HTMLButtonElement>(null);
  const cancelled = useRef(false);
  const byKey = useRef(false);
  const edit = (): void => {
    cancelled.current = false;
    byKey.current = false;
    setEditing(true);
  };
  // Back to the row's button when Enter or Escape closed the field, so the keyboard keeps its place. A click elsewhere keeps the focus it took.
  useEffect(() => {
    if (!editing && byKey.current) opener.current?.focus();
    byKey.current = false;
  }, [editing]);
  return (
    <li className="group flex items-center gap-1 rounded-md hover:bg-sky-400/10" data-owns-keys>
      {editing ? (
        <input
          // The pencil or F2 asked for a rename: the field takes the keys at once.
          // eslint-disable-next-line jsx-a11y/no-autofocus
          autoFocus
          defaultValue={label}
          aria-label={t('wall.project.rename')}
          className="m-0.5 min-w-0 flex-1 rounded border border-sky-300/40 bg-[#061a36] px-1.5 py-1 text-sm text-white"
          onFocus={(e) => e.currentTarget.select()}
          onBlur={(e) => {
            if (!cancelled.current) renameProjectItem(id, e.target.value);
            setEditing(false);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              // The row's button takes the focus before this key press ends: without this the same Enter clicks it and opens the item.
              e.preventDefault();
              byKey.current = true;
              (e.target as HTMLInputElement).blur();
            }
            if (e.key === 'Escape') {
              e.stopPropagation();
              byKey.current = true;
              cancelled.current = true;
              setEditing(false);
            }
          }}
        />
      ) : (
        <button
          ref={opener}
          type="button"
          onClick={onOpen}
          onKeyDown={(e) => {
            if (e.key === 'F2') {
              e.preventDefault();
              edit();
            }
          }}
          title={t('wall.project.renameHint')}
          className="min-w-0 flex-1 truncate px-2 py-1.5 text-left text-sm text-sky-50"
        >
          {sub ? <span className="mr-2 font-semibold text-white">{sub}</span> : null}
          {label}
        </button>
      )}
      {state ? <ViewportState state={state} compact /> : null}
      {extra}
      {editing ? null : (
        <button type="button" aria-label={t('wall.project.renameItem', { name: label })} onClick={edit} className={ROW_ICON}>
          <Pencil className="size-3.5" />
        </button>
      )}
      <button type="button" aria-label={t('wall.remove', { name: label })} onClick={() => removeProjectItem(id)} className={`mr-1 ${ROW_ICON}`}>
        <X className="size-3.5" />
      </button>
    </li>
  );
}
