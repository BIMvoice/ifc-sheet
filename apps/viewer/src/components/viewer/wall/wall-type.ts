/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The Wall's type ramp and spacing, written once. The Wall's navy surfaces
 * (header, drawer, cards, forms) each used to carry their own copy of these
 * classes, and the copies drifted: a pill was 12px in one card and 14px in
 * the next, an input 14px or 16px, a card title 30px above a 14px sheet
 * title. Every size here is a step of the viewer's type scale
 * (`--text-2xs` .. `text-*` in `index.css`); none is below its smallest.
 *
 *   eyebrow    text-2xs  11px  small caps label above a block
 *   pill, field, card body, labels  text-xs / text-sm  12-14px
 *   card title text-xl   20px  never larger than the sheet's own title block
 */

/** A rounded text button (header, toolbars, cards). Never wraps; a long label is the container's to wrap around. */
export const WALL_PILL = 'whitespace-nowrap rounded-full border border-sky-300/30 px-3 py-1 text-xs text-sky-100 hover:border-sky-300/70';

/**
 * The pill of IfcSheet's top bar: tighter than the Wall's. The bar carries about fifteen of them and, measured at 1280 px,
 * the Wall's padding put the last ones on a second row, in Romanian too (#923). Every pill of the bar uses it, those of other files too.
 */
export const HEADER_PILL = WALL_PILL.replace('px-3', 'px-1');
/** A top-bar pill holding only an icon, named by its `aria-label` and `title`. */
export const HEADER_ICON_PILL = `${HEADER_PILL} inline-flex items-center`;

/** A text input or select inside a card. */
export const WALL_FIELD = 'mt-1 w-full rounded-md border border-sky-300/30 bg-[#061a36] px-2 py-1 text-sm text-white';

/** The label above a field. */
export const WALL_LABEL = 'block text-xs text-sky-200';

/**
 * The bound every card at the side of a sheet shares: the card shrinks to the room its host
 * (`WALL_CARD_HOST`) leaves and scrolls inside itself, so a tall card never pushes the page
 * or the sheet. `min-h-0` lets a flex child go below its content height.
 */
export const WALL_CARD_BOUND = 'min-h-0 overflow-y-auto overscroll-contain';

/** Where a card sits over the sheet: top right, no taller than the sheet area less its margins. */
export const WALL_CARD_HOST = 'pointer-events-none absolute right-3 top-3 flex max-h-[calc(100%-1.5rem)] flex-col [&>*]:pointer-events-auto';

/** The surface of a card at the right of a sheet. */
export const WALL_CARD = `${WALL_CARD_BOUND} w-[340px] rounded-xl border border-sky-300/20 bg-[#0b2348]/95 p-5 text-sm leading-normal text-sky-100 shadow-2xl backdrop-blur`;
/**
 * The two small controls that stand beside the card, left of it, never on it: the button that puts the card away
 * (`CardHost`), and left of that the drawing's underlay button. The card is 340 px wide and 0.75 rem from the right;
 * each control is 1.75 rem wide. The underlay button stood in the drawing's top right corner, which is the card's
 * corner: it showed through the card, and through the pill that brings a hidden card back.
 */
export const BESIDE_WALL_CARD = 'absolute top-3 right-[calc(340px+1rem)]';
export const BESIDE_WALL_CARD_SECOND = 'absolute top-3 right-[calc(340px+3.25rem)]';

/**
 * A dialog on the Wall's navy. The base dialog is centred and as tall as its content, so one taller than the window
 * lost its top and its buttons with no way to scroll to them (the Feedback form at 620 px high). This one is never
 * taller than the window less a margin, and scrolls inside itself.
 */
export const WALL_DIALOG = 'max-h-[calc(100dvh-2rem)] max-w-lg overflow-y-auto border-sky-300/20 bg-[#08214a] text-sky-50';

/** A small-caps label: a card's eyebrow, a drawer section. */
export const WALL_EYEBROW = 'm-0 text-2xs font-medium uppercase tracking-widest text-cyan-400';

/** A card's title under its eyebrow. */
export const WALL_CARD_TITLE = 'mb-3 mt-1.5 text-xl font-light leading-snug text-white';

/** CSV and XLSX in a schedule tab's header bar (outline, as the bar's other buttons). */
export const TAB_EXPORT = 'h-7 rounded-sm border border-zinc-300 bg-transparent px-2 text-xs hover:bg-zinc-100 disabled:opacity-50 dark:border-zinc-700 dark:hover:bg-zinc-800';
