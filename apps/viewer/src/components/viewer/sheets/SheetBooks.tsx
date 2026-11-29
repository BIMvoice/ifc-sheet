/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Books in the Issue panel: make, rename, duplicate and delete a book, tick the sheets that are in it, put them in order, and print
 * the book as one PDF. The work is `project/books.ts`; the printing is `issue/run.ts` with `book`.
 */

import { useEffect, useState } from 'react';
import { useTranslation } from '@/i18n';
import { addBook, deleteBook, duplicateBook, moveSheetInBook, renameBook, setSheetInBook } from '@/project/books';
import { useProjectStore } from '@/project/project-store';
import type { ProjectSheet } from '@/project/types';
import type { SetSkin } from './set-skin';

/** The book's sheets in the book's order, then the sheets not in it by number: the list the ticks are made on. */
function listed(sheets: readonly ProjectSheet[], sheetIds: readonly string[]): { sheet: ProjectSheet; on: boolean }[] {
  const byId = new Map(sheets.map((s) => [s.id, s]));
  const on = sheetIds.flatMap((id) => { const s = byId.get(id); return s ? [{ sheet: s, on: true }] : []; });
  const rest = sheets.filter((s) => !sheetIds.includes(s.id)).map((sheet) => ({ sheet, on: false }));
  return [...on, ...rest];
}

export function SheetBooks({ skin, bookId, onBook, busy, onPrint }: { skin: SetSkin; bookId: string; onBook: (id: string) => void; busy: boolean; onPrint: () => void }) {
  const { t } = useTranslation();
  const books = useProjectStore((s) => s.books) ?? [];
  const sheets = useProjectStore((s) => s.sheets);
  const book = books.find((b) => b.id === bookId);
  const [name, setName] = useState(book?.name ?? '');
  useEffect(() => setName(book?.name ?? ''), [book?.id, book?.name]);
  // A book that was deleted (or undone away) is no longer the chosen one.
  useEffect(() => { if (bookId && !book) onBook(''); }, [bookId, book, onBook]);
  return (
    <section className="flex flex-col gap-2" aria-label={t('books.title')} data-books>
      <h3 className={skin.heading}>{t('books.title')}</h3>
      <p className={skin.note}>{t('books.hint')}</p>
      <div className="flex flex-wrap items-center gap-2">
        <select aria-label={t('books.choose')} className={skin.input} value={book?.id ?? ''} onChange={(e) => onBook(e.target.value)}>
          <option value="" className="text-black">{t('books.none')}</option>
          {books.map((b) => <option key={b.id} value={b.id} className="text-black">{b.name}</option>)}
        </select>
        <button type="button" className={skin.button} onClick={() => onBook(addBook(t('books.defaultName', { n: books.length + 1 })))}>{t('books.new')}</button>
        {book ? <button type="button" className={skin.button} onClick={() => onBook(duplicateBook(book.id, t('books.copyName', { name: book.name })) ?? '')}>{t('books.duplicate')}</button> : null}
        {book ? <button type="button" className={skin.button} onClick={() => { deleteBook(book.id); onBook(''); }}>{t('books.delete')}</button> : null}
      </div>
      {book ? (
        <>
          <input aria-label={t('books.rename')} className={skin.input} value={name} onChange={(e) => setName(e.target.value)}
            onBlur={() => (name.trim() === '' ? setName(book.name) : name.trim() !== book.name && renameBook(book.id, name))}
            onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} />
          <p className={skin.note}>{t('books.sheets')}</p>
          {sheets.length === 0 ? <p className={skin.note}>{t('books.noSheets')}</p> : (
            <ul className="m-0 flex list-none flex-col gap-1 p-0" data-book-sheets>
              {listed(sheets, book.sheetIds).map(({ sheet, on }) => (
                <li key={sheet.id} className="flex items-center gap-2" data-book-sheet={sheet.number}>
                  <label className={`${skin.check} min-w-0 flex-1`}>
                    <input type="checkbox" checked={on} onChange={(e) => setSheetInBook(book.id, sheet.id, e.target.checked)} />
                    <span className="truncate">{sheet.number} {sheet.name}</span>
                  </label>
                  {on ? (
                    <>
                      <button type="button" className={skin.fixButton} aria-label={t('books.moveUp', { number: sheet.number })} onClick={() => moveSheetInBook(book.id, sheet.id, -1)}>↑</button>
                      <button type="button" className={skin.fixButton} aria-label={t('books.moveDown', { number: sheet.number })} onClick={() => moveSheetInBook(book.id, sheet.id, 1)}>↓</button>
                    </>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
          <div className="flex flex-wrap gap-2">
            <button type="button" className={skin.button} disabled={busy || book.sheetIds.length === 0} onClick={onPrint}>{t('books.pdf')}</button>
          </div>
          <p className={skin.note}>{t('books.pdfHint')}</p>
        </>
      ) : null}
    </section>
  );
}
