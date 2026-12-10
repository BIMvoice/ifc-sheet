/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * `KeyboardShortcutsDialog`'s "What's New" tab. It lists IfcSheet's own changes, by week, from the same committed file
 * as the user guide's /docs/whats-new/ page (`whats-new/data.ts`). It used to list the engine's per-package changelogs,
 * which are not changes to IfcSheet.
 */

import { useState } from 'react';
import { ChevronDown, ChevronRight, Plus, Wrench, PenTool, Terminal } from 'lucide-react';
import { useTranslation } from '@/i18n';
import { WHATS_NEW, type ChangeCategory, type WhatsNewData } from '@/whats-new/data';

const CATEGORY = {
  New: { icon: Plus, className: 'text-emerald-500', key: 'whatsNew.category.new' },
  Fixed: { icon: Wrench, className: 'text-amber-500', key: 'whatsNew.category.fixed' },
  Drawings: { icon: PenTool, className: 'text-sky-500', key: 'whatsNew.category.drawings' },
  'Engine/CLI': { icon: Terminal, className: 'text-violet-500', key: 'whatsNew.category.engine' },
} as const satisfies Record<ChangeCategory, { icon: unknown; className: string; key: string }>;

export function WhatsNewTab({ data = WHATS_NEW }: { data?: WhatsNewData }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState<ReadonlySet<string>>(() => new Set(data.weeks.slice(0, 1).map((w) => w.week)));
  const toggle = (week: string) => setOpen((prev) => {
    const next = new Set(prev);
    if (next.has(week)) next.delete(week);
    else next.add(week);
    return next;
  });

  if (data.weeks.length === 0) return <div className="text-center py-8 text-sm text-muted-foreground">{t('whatsNew.empty')}</div>;

  return (
    <div className="space-y-1">
      <div className="flex items-baseline justify-between gap-2 border-b border-border/60 pb-2 mb-1">
        <span className="text-sm font-semibold">{t('whatsNew.title')}</span>
        <a href="/docs/whats-new/" target="_blank" rel="noopener noreferrer" className="text-2xs text-sky-500 hover:underline shrink-0">{t('whatsNew.guide')}</a>
      </div>
      {data.weeks.map((week) => {
        const expanded = open.has(week.week);
        return (
          <div key={week.week}>
            <button type="button" aria-expanded={expanded} onClick={() => toggle(week.week)} className="flex items-center gap-2 w-full py-1.5 px-1 text-left hover:bg-muted/40 transition-colors rounded">
              {expanded ? <ChevronDown className="h-3 w-3 shrink-0 text-muted-foreground" /> : <ChevronRight className="h-3 w-3 shrink-0 text-muted-foreground" />}
              <span className="text-sm font-semibold">{t('whatsNew.week', { date: week.monday })}</span>
              <span className="text-xs text-muted-foreground ml-auto">{t('whatsNew.count', { count: week.items.length })}</span>
            </button>
            {expanded && (
              <ul className="ml-5 pb-2 space-y-0.5">
                {week.items.map((item) => {
                  const { icon: Icon, className, key } = CATEGORY[item.category];
                  return (
                    <li key={item.number} className="flex items-start gap-1.5 text-sm text-muted-foreground">
                      <Icon className={`h-3 w-3 mt-0.5 shrink-0 ${className}`} aria-label={t(key)} />
                      <span>{item.title}</span>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        );
      })}
      <div className="pt-3 border-t flex flex-wrap items-center justify-center gap-4 text-2xs text-muted-foreground">
        {(Object.keys(CATEGORY) as ChangeCategory[]).map((c) => {
          const { icon: Icon, className, key } = CATEGORY[c];
          return <span key={c} className="flex items-center gap-1"><Icon className={`h-3 w-3 ${className}`} /> {t(key)}</span>;
        })}
      </div>
    </div>
  );
}
