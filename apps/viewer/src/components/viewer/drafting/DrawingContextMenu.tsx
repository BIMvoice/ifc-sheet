/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The right-click menu of a drawing (#983): a small menu at the pointer with "Repeat <last tool>"
 * first, then what the selection can do (`drawing-menu-model.ts`). A right click, the context-menu
 * key or Shift+F10 and a long press on touch open it; while a tool runs a right click finishes
 * the tool as Enter does and the menu stays shut (unless the person chose the menu, `right-click-pref.ts`).
 * The browser's own menu stays on text fields.
 *
 * `useDrawingContextMenu(hostRef)` is what a drawing's host element spreads `handlers` from;
 * it returns `menu` to render beside it.
 */

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent, type MouseEvent as ReactMouseEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from '@/i18n';
import { drawingMenuRows, finishTool, rightClickAction, type MenuRow } from './drawing-menu-model';
import { registerDrawingMenu } from './drawing-menu-bus';

/** A touch held this long (ms) without moving is a right click. */
export const LONG_PRESS_MS = 500;
const LONG_PRESS_SLOP_PX = 8;
/** The platform's own context menu event this soon after a long press opened the menu is the same gesture seen twice. */
const SAME_GESTURE_MS = 800;
/** The text-like places where the browser's own menu (copy, paste, spelling) is what a person wants. */
const OWN_MENU = '[data-drawing-menu], input, textarea, select, [contenteditable]:not([contenteditable="false"]), [data-owns-keys]';

interface Spot { x: number; y: number }

export function useDrawingContextMenu(hostRef: React.RefObject<HTMLElement | null>): { menu: ReactNode; handlers: {
  onContextMenu: (e: ReactMouseEvent) => void;
  onPointerDownCapture: (e: ReactPointerEvent) => void;
  onPointerMoveCapture: (e: ReactPointerEvent) => void;
  onPointerUpCapture: () => void;
  onPointerCancelCapture: () => void;
} } {
  const [spot, setSpot] = useState<Spot | null>(null);
  const lastPointer = useRef<Spot | null>(null);
  /** When a long press last opened the menu. */
  const pressOpenedAt = useRef(0);
  const touchAt = useRef<{ at: number; x: number; y: number; down: boolean } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const open = useCallback((at: Spot) => setSpot(at), []);
  const close = useCallback(() => setSpot(null), []);
  const clearTimer = () => { if (timer.current) { clearTimeout(timer.current); timer.current = null; } };
  useEffect(() => clearTimer, []);

  // The context-menu key and Shift+F10 reach the menu through the drafting keys (`useDraftingKeys`): at the pointer, else the middle of the drawing.
  useEffect(() => registerDrawingMenu(() => {
    const rect = hostRef.current?.getBoundingClientRect();
    open(lastPointer.current ?? { x: (rect?.left ?? 0) + (rect?.width ?? 0) / 2, y: (rect?.top ?? 0) + (rect?.height ?? 0) / 2 });
  }), [hostRef, open]);

  const onContextMenu = (e: ReactMouseEvent) => {
    if (e.target instanceof Element && e.target.closest(OWN_MENU)) return;
    e.preventDefault();
    const at = { x: e.clientX, y: e.clientY };
    lastPointer.current = at;
    // A touch that is down, or just was, is a long press: it opens the menu and never finishes a tool.
    const touch = touchAt.current;
    const fromTouch = touch !== null && (touch.down || Date.now() - touch.at < 1500);
    if (!fromTouch && rightClickAction() === 'finish') {
      finishTool();
      return;
    }
    if (fromTouch && Date.now() - pressOpenedAt.current < SAME_GESTURE_MS) return;
    open(at);
  };

  const onPointerDownCapture = (e: ReactPointerEvent) => {
    if (e.target instanceof Element && e.target.closest('[data-drawing-menu]')) return;
    lastPointer.current = { x: e.clientX, y: e.clientY };
    if (e.pointerType !== 'touch') return;
    touchAt.current = { at: Date.now(), x: e.clientX, y: e.clientY, down: true };
    clearTimer();
    if (e.target instanceof Element && e.target.closest(OWN_MENU)) return;
    const at = { x: e.clientX, y: e.clientY };
    timer.current = setTimeout(() => { timer.current = null; pressOpenedAt.current = Date.now(); open(at); }, LONG_PRESS_MS);
  };
  const onPointerMoveCapture = (e: ReactPointerEvent) => {
    lastPointer.current = { x: e.clientX, y: e.clientY };
    const t = touchAt.current;
    if (timer.current && t && Math.hypot(e.clientX - t.x, e.clientY - t.y) > LONG_PRESS_SLOP_PX) clearTimer();
  };
  const release = () => {
    clearTimer();
    if (touchAt.current) touchAt.current = { ...touchAt.current, down: false };
  };

  const menu = spot ? createPortal(<DrawingMenu at={spot} onClose={close} />, document.body) : null;
  return { menu, handlers: { onContextMenu, onPointerDownCapture, onPointerMoveCapture, onPointerUpCapture: release, onPointerCancelCapture: release } };
}

function DrawingMenu({ at, onClose }: { at: Spot; onClose: () => void }) {
  const { t } = useTranslation();
  const ref = useRef<HTMLDivElement>(null);
  const [rows] = useState<readonly MenuRow[]>(() => drawingMenuRows());
  const [placed, setPlaced] = useState<Spot>(at);
  const returnTo = useRef<HTMLElement | null>(document.activeElement instanceof HTMLElement ? document.activeElement : null);

  // Keep the menu on screen, and put the focus in it so the keyboard works at once.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const w = el.offsetWidth, h = el.offsetHeight;
    setPlaced({ x: Math.max(4, Math.min(at.x, window.innerWidth - w - 4)), y: Math.max(4, Math.min(at.y, window.innerHeight - h - 4)) });
    el.querySelector<HTMLElement>('[role="menuitem"]:not([aria-disabled="true"])')?.focus();
  }, [at]);

  // A press outside closes it, and so does a wheel or a resize that moves what it points at.
  useEffect(() => {
    const away = (e: Event) => { if (!(e.target instanceof Node && ref.current?.contains(e.target))) onClose(); };
    window.addEventListener('pointerdown', away, true);
    window.addEventListener('wheel', onClose, { passive: true });
    window.addEventListener('resize', onClose);
    const back = returnTo.current;
    return () => {
      window.removeEventListener('pointerdown', away, true);
      window.removeEventListener('wheel', onClose);
      window.removeEventListener('resize', onClose);
      if (back?.isConnected) back.focus({ preventScroll: true });
    };
  }, [onClose]);

  const items = () => [...(ref.current?.querySelectorAll<HTMLElement>('[role="menuitem"]:not([aria-disabled="true"])') ?? [])];
  const onKeyDown = (e: ReactKeyboardEvent) => {
    const list = items();
    const at = list.indexOf(document.activeElement as HTMLElement);
    const move = (to: number) => { e.preventDefault(); list[(to + list.length) % list.length]?.focus(); };
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onClose(); }
    else if (e.key === 'ArrowDown') move(at + 1);
    else if (e.key === 'ArrowUp') move(at < 0 ? -1 : at - 1);
    else if (e.key === 'Home') move(0);
    else if (e.key === 'End') move(-1);
    else if (e.key === 'Tab') { e.preventDefault(); onClose(); }
  };

  const label = (row: MenuRow): string => {
    if (!row.tool) return t(row.labelKey);
    const name = t(row.tool.key);
    return t(row.labelKey, { tool: row.tool.capitalise ? name.charAt(0) + name.slice(1).toLowerCase() : name });
  };
  const choose = (row: MenuRow) => {
    onClose();
    row.run();
  };

  return (
    <div
      ref={ref}
      role="menu"
      tabIndex={-1}
      aria-label={t('drafting.menu.label')}
      data-drawing-menu
      className="fixed z-50 min-w-48 rounded-lg border bg-popover py-1 text-sm text-popover-foreground shadow-lg"
      style={{ left: placed.x, top: placed.y }}
      onKeyDown={onKeyDown}
      // React events bubble out of a portal to the drawing that owns it: a press on the menu must not reach the drawing's tools.
      onPointerDown={(e) => e.stopPropagation()}
      onPointerMove={(e) => e.stopPropagation()}
      onPointerUp={(e) => e.stopPropagation()}
      onContextMenu={(e) => { e.preventDefault(); e.stopPropagation(); }}
    >
      {rows.map((row) => (
        <div key={row.id} role="none">
          {row.separatorBefore ? <hr className="m-0 my-1 h-px border-0 bg-border" /> : null}
          <button
            type="button"
            role="menuitem"
            aria-disabled={row.disabled ? 'true' : undefined}
            tabIndex={-1}
            className="flex w-full cursor-default items-center px-3 py-1.5 text-left outline-none focus:bg-muted aria-disabled:opacity-50"
            onClick={() => { if (!row.disabled) choose(row); }}
          >
            {label(row)}
          </button>
        </div>
      ))}
    </div>
  );
}
