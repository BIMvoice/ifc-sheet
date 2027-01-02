/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * One sheet stepped into, in place on the Wall (concept A, direction #20).
 * The rail at the left holds six large tools that only add information; the
 * card at the right says what the chosen tool does, or holds the chosen
 * drawing's one control. Picking a tool brings that drawing forward on white
 * paper to work on. Esc ends the tool, then clears the selection, then closes
 * the chooser, and nothing more: the drawing in front is left with the "Back to
 * sheet" button and the sheet with the Back link (#142).
 */

import { useCallback, type ComponentProps, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from '@/i18n';
import { endCommand, patchDraftSettings, runningCommand, startDraftCommand, takeEndedByUser, useDraftingSession } from '@/drafting/session';
import { setPlacing, useReviewUi } from '@/review/ui-store';
import { sheetGroup, type ModelExtent } from '@/project/drawing-set';
import { addDrawingToSheet } from './add-drawing-to-sheet';
import { groundPlan, hangView } from '@/project/drawing-set-actions';
import { intoStepOfView } from '@/drafting/draft-store';
import { useProjectStore } from '@/project/project-store';
import type { SectionProposal } from '@/project/section-proposals';
import type { ProjectSheet, ProjectView, SheetViewport } from '@/project/types';
import { joineryDraftViewId } from '@/joinery/view-draft-id';
import { JoineryDraftHost, type JoineryDraft } from '../joinery/JoineryDraftHost';
import { DraftingView } from '../drafting/DraftingView';
import { DxfCard } from './DxfCard';
import { printSheet } from '../sheets/sheet-export';
import { whenPensDrawn } from '../sheets/pens-on-paper';
import { useSheetContent } from '../sheets/useSheetContent';
import { AddDrawing } from './AddDrawing';
import { InfoCard } from './InfoCard';
import { SelectedHatchCard, useSelectedHatches } from './SelectedHatchCard';
import { PrintPreview } from './PrintPreview';
import { SectionTray } from './SectionTray';
import { ToolRail } from './ToolRail';
import { ScaleChips } from './WallGrid';
import { ScheduleFitOffer } from './ScheduleFitOffer';
import { SheetCanvas } from './SheetCanvas';
import { RevisionsCard } from './RevisionsCard';
import { TitleBlockCard } from './TitleBlockForm';
import { useWallNav } from './wall-nav';
import { PaperCard } from './PaperCard';
import { ViewportCard } from './ViewportCard';
import { DRAW_TOOLS, WALL_TOOLS, drawTarget, nudgeCutHeight, nudgeViewDepth, startWhenAttached } from './wall-actions';
import { registerRailStart } from './repeat-tool';
import { useSheetDrawingStart } from './sheet-drawing-start';
import { steppedHandlers } from './stepped-keys';
import { useAnnotateWhereSheet } from '@/annotate-set/use-annotate-where';
import { MIN_TO_ALIGN } from '@/project/viewport-align';
import { arrangeActions, useSheetPicks } from './sheet-arrange';
import { AlignCard } from './AlignCard';
import { useWallKeys } from './wall-key-bus';
import { keyProps } from './wall-key-title';
import { ariaKeyShortcuts } from '@/lib/commands/shortcut-label';
import { useKeyBindingsRevision } from '@/lib/commands/key-bindings';
import { CardHost, SHEET_CARD } from './CardHost';
import { WALL_PILL } from './wall-type';

/** The Wall tool that runs as a chain: each click adds the next dimension, until Esc. */
const CHAINED_TOOL = 'dimaligned';

/** The sheet's way out: printed or saved, at true paper size. */
const issue = WALL_PILL;

interface SteppedSheetProps {
  sheet: ProjectSheet;
  extent: ModelExtent | null;
  proposals: readonly SectionProposal[];
  onBack: () => void;
  /** The drawing to bring forward on arrival (from the project drawer). */
  initialFocus?: string | null;
  /** Step into another sheet (a drawing just added landed there). */
  onStep: (sheetId: string) => void;
  /** The model's joinery rows (default: the loaded models'); what the offer to split a schedule that does not fit reads. */
  scheduleRows?: ComponentProps<typeof ScheduleFitOffer>['read'];
}

export function SteppedSheet({ sheet, extent, proposals, initialFocus = null, onBack, onStep, scheduleRows }: SteppedSheetProps) {
  const { t } = useTranslation();
  const views = useProjectStore((s) => s.views);
  const sheets = useProjectStore((s) => s.sheets);
  const sheetContent = useSheetContent(sheet);
  const paperRef = useRef<SVGSVGElement>(null);
  const [fitKey, setFitKey] = useState(0);
  const viewports = useMemo(() => sheet.viewports ?? [], [sheet.viewports]);
  // The drawings chosen (Shift+click adds one); the first is the one whose card shows and the anchor of a line-up (#168).
  const { picked, chosen, choose: setChosen, toggle: togglePicked } = useSheetPicks(viewports);
  const [tool, setTool] = useState<string | null>(null);
  const [lastTool, setLastTool] = useState<string | null>(null);
  const [focusId, setFocusId] = useState<string | null>(initialFocus);
  const [adding, setAdding] = useState(false);
  const [titling, setTitling] = useState(false);
  const [revising, setRevising] = useState(false);
  const [papering, setPapering] = useState(false);
  const [dxfing, setDxfing] = useState(false);
  const [previewing, setPreviewing] = useState(false);
  // The view being dragged from the card onto the paper (#168), while the drag lasts.
  const [dragViewId, setDragViewId] = useState<string | null>(null);
  const [settingsKey, setSettingsKey] = useState(0);
  const cancelStart = useRef<() => void>(() => {});
  const slot = viewports.find((v) => v.id === chosen) ?? null;
  const view = views.find((v) => v.id === slot?.viewId) ?? null;
  const focus = views.find((v) => v.id === focusId);
  const schedules = useProjectStore((s) => s.schedules ?? []);
  const legends = useProjectStore((s) => s.legends ?? []);
  const viewName = (vp: SheetViewport | undefined): string => [...views, ...schedules, ...legends].find((v) => v.id === vp?.viewId)?.name ?? '';
  // A joinery type's view drawn on from the schedule's card (#656) is the drawing in front, as a view of its own kind of id.
  const [joineryDraft, setJoineryDraft] = useState<JoineryDraft | null>(null);
  const joineryView = useMemo<Exclude<ProjectView, { kind: '3d' }> | null>(() => (joineryDraft ? { kind: 'drafting', id: joineryDraftViewId(joineryDraft.typeId, joineryDraft.view), name: joineryDraft.name, createdAt: 0 } : null), [joineryDraft]);
  const focusView = joineryView ?? (focus && focus.kind !== '3d' ? focus : null);
  useAnnotateWhereSheet(sheet.id, viewports, picked, focus && focus.kind !== '3d' ? focus.id : null);
  const group = sheetGroup(sheet);

  // A tool ends (Esc, or it finished): the rail lets go of it; the drawing stays forward.
  const commenting = useReviewUi((s) => s.placing);
  // The dimension tool is the exception to "finished": Enter ends a chain, and the tool stays for the next one. Only Esc ends the tool (#141).
  const commandId = useDraftingSession((s) => s.commandId);
  const ran = useRef<string | null>(null);
  const toolNow = useRef(tool);
  toolNow.current = tool;
  const escaped = useRef(false);
  useEffect(() => {
    // Only a command that ran and ended lets go; before it starts there is none either.
    if (commandId !== null) {
      ran.current = commandId;
      return;
    }
    if (ran.current === null) return;
    const ended = ran.current;
    ran.current = null;
    if (ended === CHAINED_TOOL && toolNow.current === CHAINED_TOOL && !takeEndedByUser() && !escaped.current && startDraftCommand(CHAINED_TOOL)) return;
    setTool(null);
  }, [commandId]);
  useEffect(() => () => cancelStart.current(), []);

  // Drawings made while inside (a section line drawn) hang on the set at once.
  const known = useRef(new Set(views.map((v) => v.id)));
  useEffect(() => {
    if (!extent) return;
    for (const v of views) {
      if (known.current.has(v.id)) continue;
      known.current.add(v.id);
      if (v.kind === 'section' || v.detail) intoStepOfView(v.id, () => { hangView(v.id, extent); });
    }
  }, [views, extent]);

  // Esc lets go of ONE local thing, innermost first: the running tool or selection (the drawing's own keys), the chooser,
  // the title block card, the chosen drawing. It never leaves the drawing in front or the sheet: those have buttons (#142).
  // The drafting keys cancel a running tool on the same keydown, so this listener must see the state as the key found it:
  // it registers once, in a layout effect (which runs before any child's passive effect, so before the drafting keys'
  // own listeners), and reads the rest from a ref.
  const live = useRef({ focusId, chosen, adding, titling, revising, papering, dxfing, previewing });
  live.current = { focusId, chosen, adding, titling, revising, papering, dxfing, previewing };
  useLayoutEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      escaped.current = e.key === 'Escape';
      const now = live.current;
      if (e.key !== 'Escape' || now.previewing) return; // the preview, when open, takes its own Esc
      // A panel that keeps its own keys (the tour card) has Esc for itself.
      if (e.target instanceof Element && e.target.closest('[data-owns-keys]')) return;
      // A running tool or a drafted selection lets go first (the drafting keys' own Esc), and that is all this Esc does.
      if (runningCommand() || useDraftingSession.getState().selection.size > 0) return;
      // A panel in front of the sheet takes this Esc (wall-key-bus `panelEscape`), whichever listener runs first.
      if (e.defaultPrevented || useWallNav.getState().panel !== null) return;
      // The comment tool lets go first of what is not a drawing tool.
      if (useReviewUi.getState().placing) {
        setPlacing(false);
        return;
      }
      if (now.adding) setAdding(false);
      else if (now.titling) setTitling(false);
      else if (now.revising) setRevising(false);
      else if (now.papering) setPapering(false);
      else if (now.dxfing) setDxfing(false);
      else if (!now.focusId && now.chosen) setChosen(null);
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, []);

  const root = useRef<HTMLDivElement>(null);
  const refocus = useRef(false);
  /** Edit mode ends here and nowhere else: the drawing goes back on the sheet (the drawing's unmount ends any tool still running on it). */
  const leaveEditMode = useCallback((): void => {
    cancelStart.current();
    setTool(null);
    setFocusId(null);
    setJoineryDraft(null);
    refocus.current = true;
  }, []);
  // The button unmounts with the click, so focus would drop to <body>: it goes to the sheet's canvas instead, once that is back.
  const inDrawing = focusView !== null;
  useEffect(() => {
    if (inDrawing || !refocus.current) return;
    refocus.current = false;
    root.current?.querySelector<HTMLElement>('[data-sheet-canvas]')?.focus();
  }, [inDrawing]);

  const startTool = (command: string): void => {
    setLastTool(command);
    cancelStart.current();
    ran.current = null;
    setAdding(false);
    // Plain drawing goes on the drawing in front, else on the sheet's paper.
    if (DRAW_TOOLS.some((d) => d.command === command)) {
      setTool(command);
      cancelStart.current = startWhenAttached(drawTarget(command, focusView?.id, sheet.id), command);
      return;
    }
    // The Wall's dimension tool chains: a SINGLE typed earlier in the session does not carry over (#141).
    if (command === CHAINED_TOOL) patchDraftSettings({ dimContinuous: true });
    // A section line is drawn on a plan: the chosen one, else the lowest.
    // A detail marks its area on the drawing in front, else the chosen one, else the lowest plan.
    const target = command === 'sectionline' && view?.kind !== 'plan' ? groundPlan(views) : command === 'detail' ? focusView ?? view ?? groundPlan(views) : view;
    if (!target || target.kind === '3d') return;
    setTool(command);
    setFocusId(target.id);
    cancelStart.current = startWhenAttached(target.id, command);
  };

  // "Repeat last tool" starts through the rail, like a click on the tool. A tool the rail does not offer (typed, say) starts on its own.
  const railStartRef = useRef(startTool);
  railStartRef.current = startTool;
  useEffect(() => registerRailStart((command) => {
    if ([...DRAW_TOOLS, ...WALL_TOOLS].some((x) => x.command === command)) railStartRef.current(command); else startDraftCommand(command);
  }), []);

  /** The tool's Done: ends it and lets the rail go, without Esc or Enter (#166). The dimension chain does not start again. */
  const stopTool = useCallback((): void => {
    cancelStart.current();
    endCommand();
    setTool(null);
  }, []);

  /** A tool's one-action twin: run it on the drawing in front (or the chosen one), its note appears in the drawing's command line. */
  const runAll = (command: string): boolean => {
    cancelStart.current();
    ran.current = null;
    setAdding(false);
    const target = focusView ?? view;
    if (!target || target.kind === '3d') return false;
    setTool(null);
    setFocusId(target.id);
    cancelStart.current = startWhenAttached(target.id, command);
    return true;
  };
  useSheetDrawingStart(startTool, runAll);

  // Choosing a drawing brings its card back in place of the title block's.
  const choose = useCallback((viewportId: string | null): void => {
    setChosen(viewportId);
    if (viewportId) {
      setTitling(false);
      setRevising(false);
      setPapering(false);
    }
  }, [setChosen]);
  const pick = useCallback((viewportId: string): void => { togglePicked(viewportId); setTitling(false); setRevising(false); setPapering(false); }, [togglePicked]);
  const open = useCallback((vp: SheetViewport): void => {
    const v = useProjectStore.getState().views.find((x) => x.id === vp.viewId);
    if (v && v.kind !== '3d') setFocusId(v.id);
    // A schedule (or a legend) has no drawing to open: its settings are the card, which comes forward with the name ready to type over.
    else if (!v) {
      choose(vp.id);
      setSettingsKey((k) => k + 1);
    }
  }, [choose]);
  const cardHost = useRef<HTMLDivElement>(null);
  const hatches = useSelectedHatches();
  useEffect(() => {
    if (settingsKey === 0) return;
    const name = cardHost.current?.querySelector<HTMLInputElement>('aside input');
    name?.focus();
    name?.select();
  }, [settingsKey]);
  const nudge = useCallback((vp: SheetViewport, steps: number): void => {
    const v = useProjectStore.getState().views.find((x) => x.id === vp.viewId);
    if (v?.kind === 'plan') nudgeCutHeight(v.id, steps);
    else if (v?.kind === 'section' || v?.kind === 'elevation') nudgeViewDepth(v.id, steps);
  }, []);

  // Lining up and spacing the drawings chosen: offered with two chosen (spacing: three), the first chosen being the anchor (#168).
  const arrange = focusView ? arrangeActions(sheet.id, [], viewports, sheetContent.boxOf) : arrangeActions(sheet.id, picked, viewports, sheetContent.boxOf);
  // The sheet's own controls, which the keys share with the buttons; they show with no drawing in front.
  const fit = useCallback(() => setFitKey((k) => k + 1), []);
  // A heavy view's pens may still be coming from the pens worker: the print waits for them, and prints nothing without them.
  const print = useCallback(() => { const paper = paperRef.current; if (paper) whenPensDrawn(paper, 'print', () => printSheet(paper, sheet)); }, [sheet]);
  const at = sheets.findIndex((s) => s.id === sheet.id);
  // Stepping to another sheet unmounts this one: never in the middle of a drafting command (a half-drawn
  // polyline would be lost) or with a drawing in front. Then PageUp / PageDown are not on offer and stay the browser's.
  const drafting = commandId !== null || runningCommand() !== null;
  const canStep = !drafting && !focusView;
  const neighbour = (to: number): (() => void) | null => (canStep && sheets[to] ? () => onStep(sheets[to].id) : null);
  // One function per sheet button, which its key (when the person gave it one, #166) runs too.
  const toggleComment = () => setPlacing(!useReviewUi.getState().placing);
  const togglePaper = () => { setPapering((x) => !x); setTitling(false); setRevising(false); setDxfing(false); };
  const toggleTitle = () => { setTitling((x) => !x); setPapering(false); setRevising(false); setDxfing(false); };
  const toggleRevisions = () => { setRevising((x) => !x); setTitling(false); setPapering(false); setDxfing(false); };
  const preview = () => setPreviewing(true);
  const exportDxf = () => { setDxfing((x) => !x); setPapering(false); setTitling(false); setRevising(false); };
  const onSheet = <T,>(f: T): T | null => (focusView ? null : f);
  useWallKeys(steppedHandlers({
    startTool,
    toggleAdd: () => setAdding((a) => !a),
    fit: onSheet(fit),
    print: onSheet(print),
    previous: at > 0 ? neighbour(at - 1) : null,
    next: at >= 0 ? neighbour(at + 1) : null,
    back: onBack,
    leaveEdit: focusView ? leaveEditMode : null,
    comment: onSheet(toggleComment),
    paper: onSheet(togglePaper),
    titleBlock: onSheet(toggleTitle),
    revisions: onSheet(toggleRevisions),
    printPreview: onSheet(preview),
    exportDxf: onSheet(exportDxf),
    arrange,
  }));
  useKeyBindingsRevision(); // a rebinding or preset switch redraws the keys the buttons name

  return (
    <div ref={root} className="flex h-full min-h-0 flex-col">
      <div className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-2 px-6 pb-2 pt-3 text-sm text-sky-100">
        <button type="button" className="text-cyan-400 hover:text-cyan-300" aria-keyshortcuts={ariaKeyShortcuts('wall.back') || undefined} onClick={onBack}>{t('wall.back')}</button>
        <span className="text-sky-200/50">/</span>
        <span className="min-w-0 truncate font-semibold text-white">{sheet.number} {sheet.name}</span>
        {focusView ? <><span className="text-sky-200/50">/</span><span className="text-white">{focusView.name}</span></> : null}
        {focusView ? <button type="button" className={issue} aria-keyshortcuts={ariaKeyShortcuts('wall.leaveEdit') || undefined} onClick={leaveEditMode}>{t('wall.leaveEdit')}</button> : null}
        <span className="flex-1" />
        {group && group !== 'schedules' && !focusView ? <ScaleChips group={group} extent={extent} labelFromWide /> : null}
        {!focusView ? (
          <>
            <button type="button" className={issue} aria-pressed={commenting} title={t('review.tool.hint')} aria-keyshortcuts={ariaKeyShortcuts('wall.comment') || undefined} onClick={toggleComment}>{t('review.tool')}</button>
            <button type="button" className={issue} aria-pressed={papering} {...keyProps(t, t('wall.paper.button'), 'wall.paper')} onClick={togglePaper}>{t('wall.paper.button')}</button>
            <button type="button" className={issue} aria-pressed={titling} {...keyProps(t, t('wall.tb.title'), 'wall.titleBlock')} onClick={toggleTitle}>{t('wall.tb.title')}</button>
            <button type="button" className={issue} aria-pressed={revising} {...keyProps(t, t('revision.title'), 'wall.revisions')} onClick={toggleRevisions}>{t('revision.title')}</button>
            <button type="button" className={issue} {...keyProps(t, t('wall.fit'), 'wall.fit')} onClick={fit}>{t('wall.fit')}</button>
            <button type="button" className={issue} {...keyProps(t, t('printPreview.open'), 'wall.printPreview')} onClick={preview}>{t('printPreview.open')}</button>
            <button type="button" className={issue} aria-label={t('wall.export.pdf')} {...keyProps(t, t('wall.export.pdf'), 'wall.print')} onClick={print}>{t('wall.export.pdfShort')}</button>
            <button type="button" className={issue} aria-pressed={dxfing} {...keyProps(t, t('wall.export.open'), 'wall.exportDxf')} onClick={exportDxf}>{t('wall.export.open')}</button>
          </>
        ) : null}
      </div>
      <div className="flex min-h-0 flex-1 gap-4 px-6 pb-4">
        <ToolRail active={tool} last={lastTool} onTool={(command) => (command === tool ? stopTool() : startTool(command))} adding={adding} onAdd={() => setAdding((a) => !a)} viewKind={focusView?.kind ?? view?.kind ?? null} onAll={runAll} />
        <main className="relative min-w-0 flex-1">
          {focusView ? (
            <div className="absolute inset-0 overflow-hidden rounded-md bg-white text-zinc-900">
              {joineryDraft ? <JoineryDraftHost draft={joineryDraft} onDone={leaveEditMode} /> : <DraftingView key={focusView.id} view={focusView} bare />}
            </div>
          ) : (
            <div className="absolute inset-0 overflow-hidden rounded-md">
              <SheetCanvas ref={paperRef} sheet={sheet} sheetContent={sheetContent} chosenId={slot?.id ?? null} onChoose={choose} onPick={pick} pickedIds={picked} onOpen={open} onNudge={nudge} fitKey={fitKey} dropView={views.find((v) => v.id === dragViewId) ?? null} extent={extent} />
            </div>
          )}
          <CardHost ref={cardHost} subject={tool ?? (hatches.length > 0 || !focusView ? SHEET_CARD : null)}>
            {tool ? <InfoCard tool={tool} drawingOn={focusView?.name ?? null} onDone={stopTool} />
              : hatches.length > 0 && !papering && !titling && !revising && !dxfing ? <SelectedHatchCard hatches={hatches} drawingOn={focusView?.name ?? null} />
              : focusView ? null
                : dxfing ? <DxfCard sheet={sheet} paper={paperRef.current} onClose={() => setDxfing(false)} />
                : papering ? <PaperCard sheet={sheet} extent={extent} boxOf={sheetContent.boxOf} onClose={() => setPapering(false)} />
                : titling ? <TitleBlockCard sheet={sheet} onClose={() => setTitling(false)} />
                  : revising ? <RevisionsCard sheet={sheet} onClose={() => setRevising(false)} />
                  : picked.length >= MIN_TO_ALIGN ? <AlignCard count={picked.length} anchorName={viewName(viewports.find((v) => v.id === picked[0]))} arrange={arrange} />
                  : <ViewportCard sheet={sheet} slot={slot} onOpen={open} onChoose={setChosen} onDrawIn={setJoineryDraft} drawingBounds={slot ? sheetContent.content(slot).drawing?.bounds ?? null : null} extent={extent} onDragView={setDragViewId} />}
          </CardHost>
          {focusView || tool ? null : <ScheduleFitOffer sheet={sheet} read={scheduleRows} />}
          {adding ? (
            <div className="pointer-events-none absolute inset-x-3 bottom-3 top-1 flex items-end justify-center [&>*]:pointer-events-auto">
              <AddDrawing
                onClose={() => setAdding(false)}
                onSection={() => startTool('sectionline')}
                onDetail={() => startTool('detail')}
                onSheet={(sheetId) => { setAdding(false); onStep(sheetId); }}
                onView={(viewId) => { setAdding(false); addDrawingToSheet(sheet, viewId, extent, onStep, setChosen, t); }}
              />
            </div>
          ) : null}
        </main>
      </div>
      {previewing && paperRef.current ? <PrintPreview sheet={sheet} paper={paperRef.current} sheetContent={sheetContent} onClose={() => setPreviewing(false)} /> : null}
      {!focusView && group === 'sections' ? (
        <div className="flex shrink-0 justify-center px-6 pb-3">
          <SectionTray sheet={sheet} slotId={slot?.id ?? null} proposals={proposals} />
        </div>
      ) : null}
      {!focusView && !tool ? (
        <footer className="flex shrink-0 items-baseline gap-3 border-t border-zinc-200 bg-white px-6 py-2 text-xs text-zinc-700">
          <strong className="shrink-0 whitespace-nowrap text-zinc-900">{t('wall.sheetHint.title')}</strong>
          <span>{t('wall.sheetHint.body')}</span>
        </footer>
      ) : null}
    </div>
  );
}
