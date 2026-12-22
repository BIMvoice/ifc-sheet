/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * A sheet tab: the paper (pan with the middle button or a drag on empty
 * paper, zoom with the wheel), views dropped from the Project Navigator
 * become viewports, a click selects a viewport and a drag moves it, Delete
 * removes it. The side panel edits paper, title block and viewport.
 */

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useProjectStore } from '@/project/project-store';
import { addViewport, paperOf, removeViewport, updateViewport } from '@/project/sheets';
import { runAsOneUndoStep } from '@/drafting/draft-store';
import { parsePat } from '@/drafting/hatch/pattern';
import { capturePointer } from '@/lib/pointer-capture';
import type { ProjectSheet, SheetViewport } from '@/project/types';
import { VIEW_DRAG_TYPE } from '../project/ProjectTreeRow';
import { SheetPaper } from './SheetPaper';
import { useSheetContent } from './useSheetContent';
import { SheetPanel } from './SheetPanel';
import { exportSheetSvg, printSheet } from './sheet-export';
import { exportSheetDxf } from './sheet-dxf';
import { whenPensDrawn } from './pens-on-paper';
import { useSheetDrafting } from './useSheetDrafting';
import { CommandLine } from '../drafting/CommandLine';
import { useDraftingKeys } from '../drafting/useDraftingKeys';
import { useDrawingContextMenu } from '../drafting/DrawingContextMenu';
import { pressEscape } from '@/drafting/session';
import { submitTypedLine } from '../drafting/typed-line';

interface Pan { x: number; y: number; k: number }

export function SheetView({ sheet }: { sheet: ProjectSheet }) {
  const views = useProjectStore((s) => s.views);
  const layers = useProjectStore((s) => s.draftLayers);
  const projectName = useProjectStore((s) => s.name);
  const patternText = useProjectStore((s) => s.hatchPatterns ?? '');
  const extraPatterns = useMemo(() => parsePat(patternText).patterns, [patternText]);
  const hostRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const [pan, setPan] = useState<Pan>({ x: 20, y: 20, k: 1 });
  const [selected, setSelected] = useState<string | null>(null);
  const drag = useRef<{ kind: 'pan' | 'move'; sx: number; sy: number; start: Pan; vp?: SheetViewport; sheet?: ProjectSheet; last?: { x: number; y: number } } | null>(null);
  // The live drag wrote the sheet step by step; the history gets the one move, from the start to the end.
  const endDrag = (): void => {
    const d = drag.current;
    drag.current = null;
    if (d?.kind === 'move' && d.vp && d.sheet && d.last) {
      const { vp: from, last, sheet: start } = d;
      useProjectStore.setState((s) => ({ sheets: s.sheets.map((o) => (o.id === start.id ? start : o)) }));
      runAsOneUndoStep(() => updateViewport(start.id, from.id, last));
    }
  };
  const paper = paperOf(sheet);

  // Fit the paper into the view on open and when the paper changes.
  useLayoutEffect(() => {
    const el = hostRef.current;
    if (!el) return;
    const { width, height } = el.getBoundingClientRect();
    const k = Math.min((width - 40) / paper.w, (height - 40) / paper.h);
    setPan({ k: Math.max(k, 0.05), x: (width - paper.w * k) / 2, y: (height - paper.h * k) / 2 });
  }, [paper.w, paper.h]);

  const { content, boxOf } = useSheetContent(sheet);

  const toPaper = (clientX: number, clientY: number) => {
    const rect = hostRef.current?.getBoundingClientRect();
    return { x: (clientX - (rect?.left ?? 0) - pan.x) / pan.k, y: (clientY - (rect?.top ?? 0) - pan.y) / pan.k };
  };
  const viewportAt = (p: { x: number; y: number }) => [...(sheet.viewports ?? [])].reverse()
    .find((v) => Math.abs(p.x - v.x) <= boxOf(v).width / 2 && Math.abs(p.y - v.y) <= boxOf(v).height / 2) ?? null;

  useEffect(() => {
    const el = hostRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const rect = el.getBoundingClientRect();
      const sx = e.clientX - rect.left;
      const sy = e.clientY - rect.top;
      const f = Math.exp(-e.deltaY * 0.0015);
      setPan((p) => {
        const k = Math.min(Math.max(p.k * f, 0.05), 40);
        return { k, x: sx - (sx - p.x) * (k / p.k), y: sy - (sy - p.y) * (k / p.k) };
      });
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!selected || (e.key !== 'Delete' && e.key !== 'Backspace')) return;
      if (e.target instanceof HTMLElement && ['INPUT', 'SELECT', 'TEXTAREA'].includes(e.target.tagName)) return;
      removeViewport(sheet.id, selected);
      setSelected(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selected, sheet.id]);

  // Drafting on the paper itself (annotations, lines), in millimetres.
  const sheetDrafting = useSheetDrafting(sheet.id, pan, extraPatterns);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const [text, setText] = useState('');
  const lastPaper = useRef<{ x: number; y: number } | null>(null);
  useDraftingKeys({ inputRef, setText, submit: () => submitTypedLine('', lastPaper.current) });
  const contextMenu = useDrawingContextMenu(hostRef);

  const selectedVp = (sheet.viewports ?? []).find((v) => v.id === selected) ?? null;
  return (
    <div className="flex h-full w-full min-h-0">
      <div className="flex min-w-0 flex-1 flex-col">
        <div
          ref={hostRef}
          data-sheet-canvas
          className={`relative min-h-0 flex-1 overflow-hidden touch-none ${sheetDrafting.drafting ? 'cursor-none' : ''}`}
          onDragOver={(e) => {
            if (e.dataTransfer.types.includes(VIEW_DRAG_TYPE)) {
              e.preventDefault();
              e.dataTransfer.dropEffect = 'copy';
            }
          }}
          onDrop={(e) => {
            const viewId = e.dataTransfer.getData(VIEW_DRAG_TYPE);
            if (!viewId) return;
            e.preventDefault();
            const at = toPaper(e.clientX, e.clientY);
            setSelected(addViewport(sheet.id, viewId, at, views.find((v) => v.id === viewId)?.scale ?? 100));
          }}
          onPointerDown={(e) => {
            capturePointer(e.currentTarget, e.pointerId);
            const p = toPaper(e.clientX, e.clientY);
            if (e.button === 0 && sheetDrafting.down(p, e.shiftKey)) {
              setSelected(null);
              return;
            }
            const vp = e.button === 0 ? viewportAt(p) : null;
            setSelected(vp?.id ?? null);
            drag.current = { kind: vp ? 'move' : 'pan', sx: e.clientX, sy: e.clientY, start: pan, vp: vp ?? undefined, sheet };
          }}
          onPointerMove={(e) => {
            lastPaper.current = toPaper(e.clientX, e.clientY);
            sheetDrafting.move(lastPaper.current);
            const d = drag.current;
            if (!d) return;
            const dx = e.clientX - d.sx;
            const dy = e.clientY - d.sy;
            if (d.kind === 'pan') setPan({ ...d.start, x: d.start.x + dx, y: d.start.y + dy });
            else if (d.vp) { const to = { x: d.vp.x + dx / pan.k, y: d.vp.y + dy / pan.k }; d.last = to; updateViewport(sheet.id, d.vp.id, to); }
          }}
          onPointerUp={(e) => { sheetDrafting.up(toPaper(e.clientX, e.clientY)); endDrag(); }}
          {...contextMenu.handlers}
        >
          <div className="absolute left-0 top-0" style={{ transform: `translate(${pan.x}px, ${pan.y}px)` }}>
            <SheetPaper
              ref={svgRef}
              sheet={sheet}
              projectName={projectName}
              content={content}
              layers={layers}
              extraPatterns={extraPatterns}
              selectedViewportId={selected}
              pxPerMm={pan.k}
              sheetDrafts={sheetDrafting.entities}
            />
          </div>
          {sheetDrafting.overlay}
          {contextMenu.menu}
        </div>
        <CommandLine ref={inputRef} value={text} onChange={setText} onSubmit={() => { submitTypedLine(text, lastPaper.current); setText(''); }} onEscape={() => { setText(''); pressEscape(); }} />
      </div>
      <SheetPanel
        sheet={sheet}
        viewport={selectedVp}
        box={selectedVp ? boxOf(selectedVp) : null}
        viewportName={views.find((v) => v.id === selectedVp?.viewId)?.name ?? ''}
        onExportSvg={() => { const svg = svgRef.current; if (svg) whenPensDrawn(svg, 'svg', () => exportSheetSvg(svg, sheet)); }}
        onPrint={() => { const svg = svgRef.current; if (svg) whenPensDrawn(svg, 'print', () => printSheet(svg, sheet)); }}
        onExportDxf={() => { const svg = svgRef.current; if (svg) whenPensDrawn(svg, 'dxf', () => exportSheetDxf(svg, sheet)); }}
      />
    </div>
  );
}
