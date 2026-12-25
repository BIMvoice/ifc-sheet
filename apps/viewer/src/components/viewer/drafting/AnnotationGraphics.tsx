/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * One annotation, drawn in screen space over the drawing: text, leader,
 * dimensions, level marks, grid axes and hatches (pattern lines clipped to the
 * boundary, even-odd, so islands stay open) — as its styles say
 * (`drafting/styles.ts`: font, arrow, placement, precision…, with the
 * element's own overrides).
 *
 * General rules, whatever the style: text reads left to right, and bottom to
 * top when it runs vertically (`readableDeg`); a dimension's value sits
 * above its line — left of it when the line is vertical — unless the style
 * or the element places it centred (the line broken under it) or below.
 */

import { memo, useId, useMemo } from 'react';
import { arrowMark, frameOutline, paperBox, asLineAlign, asTextAlign, dimLayoutOptions, wrapWidthOf, type LineAlign, flattenShape, layoutRuns, leaderHeadLoops, leaderHeadSize, levelLabel, missingSymbolMark, placeSymbol, liveSymbol, withLevelName, type LeaderEnd, type LiveSymbolContext, type TextAlign } from '@bimvoice/ifcsheet';
import { axisLayout, dimensionLayout, HATCH_UNIT_M, textLeader } from '@/drafting/annotation';
import { witnessLine } from '@/drafting/level-mark';
import { drawingToScreen, screenSigns, type SectionAxisName, type ViewTransform } from '@/drafting/frame';
import { leaderTextRight } from '@/drafting/leader-segments';
import { findPattern } from '@/drafting/hatch/library';
import { hatchSegments } from '@/drafting/hatch/fill';
import {
  DEFAULT_DIM_STYLE, DEFAULT_TEXT_STYLE, dashOf, fontFamily, readableDeg,
  type DimStyle, type TextStyle,
} from '@/drafting/styles';
import { textBlock, type TextFrame } from '@/drafting/text-block';
import { textWidthEm } from '@/drafting/text-width';
import type { AnnotationShape, Pt } from '@/drafting/types';
import type { HatchPattern } from '@/drafting/hatch/pattern';
import { useSheetLocale } from '@/project/units-and-numbers';
import { useProjectStore } from '@/project/project-store';

/** The styles an annotation is drawn with (resolved from its params). */
export interface AnnotationLook {
  text: TextStyle;
  dim: DimStyle;
}

const DEFAULT_LOOK: AnnotationLook = { text: DEFAULT_TEXT_STYLE, dim: DEFAULT_DIM_STYLE };

interface Props {
  shape: AnnotationShape;
  color: string;
  selected: boolean;
  transform: ViewTransform;
  axis: SectionAxisName;
  extraPatterns: readonly HatchPattern[];
  /** Multiplies stroke widths and minimum sizes: 1 on screen (px), ~0.25 on paper (mm). */
  strokeScale?: number;
  look?: AnnotationLook;
  /** Drawing units per paper millimetre (view scale / 1000; 1 on a sheet). */
  paperUnit?: number;
  /** What the drawing tells the symbols computed from it (scale bar, north arrow, coordinate point). */
  symbols?: LiveSymbolContext | null;
  /** The view's switch for the storey names on its level marks (`ProjectView.levelNames`); absent: each mark by its own (#979). */
  levelNames?: boolean;
}

/** A drawing-space direction as a screen angle in degrees, folded to read (left → right, bottom → top). */
function readableAngle(angle: number, axis: SectionAxisName): number {
  const { kx, ky } = screenSigns(axis);
  return readableDeg((Math.atan2(Math.sin(angle) * ky, Math.cos(angle) * kx) * 180) / Math.PI);
}

function polyline(pts: Pt[], t: ViewTransform, axis: SectionAxisName, close = false, digits = 2): string {
  const s = pts.map((p) => drawingToScreen(p, t, axis));
  return s.length ? `M${s.map((p) => `${p.x.toFixed(digits)} ${p.y.toFixed(digits)}`).join('L')}${close ? 'Z' : ''}` : '';
}

interface LabelProps {
  at: Pt;
  text: string;
  px: number;
  deg: number;
  color: string;
  style: TextStyle;
  /** The point of the text's block `at` is. */
  anchor?: TextAlign;
  /** How the lines lie in the block (#977); absent: as it is anchored. Justified only with a `wrap` (#978). */
  align?: LineAlign;
  /** The width the text wraps in, in text heights (#978); absent: it does not wrap. */
  wrap?: number;
  /** Baseline shift in the text's own frame, px (negative: up, toward the reader's "above"). */
  shift?: number;
  /** Paper behind the text (a dimension value centred on its line), or inside its frame; `solid` hides it in the DXF too (a text that stands on a line of the drawing). */
  mask?: boolean | 'solid';
  /** An outline round the text. */
  frame?: TextFrame;
}

/** SVG's words for how a line lies about its point. */
const SVG_ANCHOR = { left: 'start', center: 'middle', right: 'end' } as const satisfies Record<TextAlign, string>;

/** The width a run of text is drawn to: the one its block was laid out with. Not for a single character: the spacing is spread over the gaps between characters, and one character has none, so the PDF writer divides by zero and writes `-Infinity Tc` (#292). */
const runLength = (text: string, width: number): number | undefined => ([...text.trim()].length > 1 ? width || undefined : undefined);

function Label({ at, text, px, deg, color, style, anchor = 'center', align = anchor, shift = 0, mask = false, frame, wrap }: LabelProps) {
  const size = Math.max(px, 1);
  const block = textBlock(text, size, frame, style, { anchor, align, ...(wrap === undefined ? {} : { width: wrap }) });
  const font = { fill: color, fontSize: size, fontFamily: fontFamily(style.font), fontWeight: style.bold ? 700 : 400, fontStyle: style.italic ? 'italic' : 'normal' } as const;
  const paper = paperBox(size, block.box.x0, block.box.x1, block.lines[0]?.y, block.lines.at(-1)?.y);
  const shape = block.frame;
  const stroke = { fill: 'none', stroke: color, strokeWidth: Math.max(size * 0.06, 0.5) };
  return (
    <g transform={`rotate(${deg.toFixed(2)} ${at.x} ${at.y}) translate(0 ${shift.toFixed(2)})`}>
      {mask && !shape ? <path d={`M${at.x + paper.x0} ${at.y + paper.y0}H${at.x + paper.x1}V${at.y + paper.y1}H${at.x + paper.x0}Z`} data-dxf-fill={mask === 'solid' ? 'solid' : undefined} fill="#ffffff" stroke="none" /> : null}
      {mask && shape ? <path d={`M${frameOutline(shape).map((p) => `${(at.x + p.x).toFixed(3)} ${(at.y + p.y).toFixed(3)}`).join('L')}Z`} data-dxf-fill="solid" {...stroke} fill="#ffffff" /> : null}
      {!mask && shape?.kind === 'rect' ? <rect x={at.x + shape.x} y={at.y + shape.y} width={shape.w} height={shape.h} rx={shape.radius} {...stroke} /> : null}
      {!mask && shape?.kind === 'ellipse' ? <ellipse cx={at.x + shape.cx} cy={at.y + shape.cy} rx={shape.rx} ry={shape.ry} {...stroke} /> : null}
      {!mask && shape?.kind === 'polygon' ? <polygon points={shape.points.map((p) => `${(at.x + p.x).toFixed(3)},${(at.y + p.y).toFixed(3)}`).join(' ')} {...stroke} /> : null}
      {block.lines.map((line, i) => (line.words
        // A justified line (#978): each word set on its own where the line breaker spread it, as the PDF and the DXF set it.
        ? line.words.map((word, j) => (
          <text key={`${i}.${j}`} x={at.x + word.x} y={at.y + line.y} {...font} textAnchor={SVG_ANCHOR[word.align]} textLength={runLength(word.text, word.w)} lengthAdjust="spacing">{word.text}</text>
        ))
        : (
          <text
            key={i}
            x={at.x + line.x}
            y={at.y + line.y}
            {...font}
            textAnchor={SVG_ANCHOR[block.align]}
            // The width the frame was measured for (a wrapped line: the width the line breaker measured, #978): a renderer that hints
            // advances at small sizes, or a screen face other than the PDF's, would otherwise run the text past it.
            textLength={runLength(line.text, line.w ?? textWidthEm(line.text, style) * size)}
            lengthAdjust="spacing"
          >
            {line.text}
          </text>
        )))}
    </g>
  );
}

/** An arrow end of the kind the style asks for, at `p` pointing along `dir` (screen): the engine's mark (`arrowMark`), as a path. */
function arrowPath(kind: DimStyle['arrow'], p: Pt, dir: Pt, size: number): { d: string; fill: boolean } {
  const mark = arrowMark(kind, p, dir, size);
  if (!mark) return { d: '', fill: false };
  if (mark.kind === 'dot') {
    const { c, r } = mark;
    return { d: `M${c.x - r} ${c.y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0`, fill: true };
  }
  return { d: `M${mark.pts.map((q) => `${q.x} ${q.y}`).join('L')}${mark.fill ? 'Z' : ''}`, fill: mark.fill };
}

/**
 * A leader's head at `tip` pointing along `dir` (screen), the end its shape asks for (#842): the engine's loops
 * (`leaderHeadLoops`, which the PDF, SVG and DXF of `ifcsheet build` draw too), filled, and marked as a solid fill so the
 * sheet's DXF writes it as a hatch rather than leave it out. Nothing for a leader with no end.
 */
function LeaderHead({ end, tip, dir, size, color }: { end: LeaderEnd | undefined; tip: Pt; dir: Pt; size: number; color: string }) {
  const d = leaderHeadLoops(end, tip, dir, size).map((loop) => `M${loop.slice(0, -1).map((q) => `${q.x} ${q.y}`).join('L')}Z`).join('');
  return d ? <path d={d} fill={color} data-dxf-fill="solid" /> : null;
}

function Hatch({ shape, color, t, axis, extraPatterns, k }: { shape: Extract<AnnotationShape, { type: 'hatch' }>; color: string; t: ViewTransform; axis: SectionAxisName; extraPatterns: readonly HatchPattern[]; k: number }) {
  const clipId = useId();
  const pattern = findPattern(shape.pattern, extraPatterns);
  const outline = shape.loops.map((l) => polyline(l, t, axis, true)).join('');
  // Pattern lines are computed in drawing space once per shape, then mapped to the screen.
  const segments = useMemo(
    () => (pattern && !pattern.solid ? hatchSegments(shape.loops, pattern, { scale: shape.scale * HATCH_UNIT_M, angleDeg: shape.angle }).segments : []),
    [shape.loops, shape.scale, shape.angle, pattern],
  );
  if (!pattern || pattern.solid) {
    // A masking fill (#681) is opaque and in its own colour, so it hides what is drawn before it; the DXF reads the fill colour.
    const mask = shape.opaque === true && !!pattern;
    return <path d={outline} data-dxf-fill={pattern ? 'solid' : undefined} fill={mask ? shape.fill ?? '#ffffff' : color} fillOpacity={mask ? 1 : pattern ? 0.85 : 0.15} fillRule="evenodd" stroke={color} strokeWidth={0.75 * k} />;
  }
  const d = segments.map((s) => {
    const a = drawingToScreen(s.a, t, axis);
    const b = drawingToScreen(s.b, t, axis);
    return a.x === b.x && a.y === b.y ? `M${a.x.toFixed(2)} ${a.y.toFixed(2)}h0.01` : `M${a.x.toFixed(2)} ${a.y.toFixed(2)}L${b.x.toFixed(2)} ${b.y.toFixed(2)}`;
  }).join('');
  return (
    <g>
      <clipPath id={clipId}><path d={outline} clipRule="evenodd" /></clipPath>
      <path d={d} stroke={color} strokeWidth={0.6 * k} strokeLinecap="round" fill="none" clipPath={`url(#${clipId})`} />
      <path d={outline} fill="none" stroke={color} strokeWidth={0.4 * k} strokeOpacity={0.6} />
    </g>
  );
}

/** A symbol instance: the definition's shapes at the instance's place, scale and rotation; text in the project's Standard text style. */
function Symbol({ shape, color, t, axis, k, look, live }: { shape: Extract<AnnotationShape, { type: 'symbol' }>; color: string; t: ViewTransform; axis: SectionAxisName; k: number; look: AnnotationLook; live?: LiveSymbolContext | null }) {
  const { def, at } = liveSymbol(shape, live);
  const up = axis === 'down' ? -1 : 1;
  const placed = def ? placeSymbol(def, at, up) : null;
  const geometry = placed ? placed.geometry : missingSymbolMark(shape);
  const d = geometry.map((g) => { const f = flattenShape(g); return polyline(f.pts, t, axis, f.closed); }).join('');
  return (
    <g>
      <path d={d} stroke={color} strokeWidth={k} fill="none" strokeLinejoin="round" strokeDasharray={def ? undefined : `${3 * k} ${2 * k}`} />
      {placed?.texts.map((x, i) => {
        const at = drawingToScreen(x.p, t, axis);
        return <Label key={i} at={at} text={x.text} px={x.height * t.scale} deg={readableAngle(x.rotation, axis)} color={color} style={look.text} anchor={x.align ?? 'left'} />;
      })}
    </g>
  );
}

export const AnnotationGraphics = memo(function AnnotationGraphics({
  shape, color: base, selected, transform: t, axis, extraPatterns, strokeScale: k = 1, look = DEFAULT_LOOK, paperUnit = 0.1, symbols, levelNames,
}: Props) {
  const locale = useSheetLocale();
  const levels = useProjectStore((st) => st.levels);
  const s = (p: Pt) => drawingToScreen(p, t, axis);
  if (shape.type === 'hatch') return <Hatch shape={shape} color={selected ? '#2563eb' : base} t={t} axis={axis} extraPatterns={extraPatterns} k={k} />;
  if (shape.type === 'symbol') return <Symbol shape={shape} color={selected ? '#2563eb' : base} t={t} axis={axis} k={k} look={look} live={symbols} />;
  const textColor = selected ? '#2563eb' : look.text.color ?? base;
  const px = shape.height * t.scale;
  // Which way is up on the screen in this view's drawing y: a text's leader and a moved figure's leader sit by it, not by the session's.
  const up: 1 | -1 = screenSigns(axis).ky === 1 ? -1 : 1;
  /** Paper millimetres → screen px. */
  const mm = (v: number) => v * paperUnit * t.scale;
  switch (shape.type) {
    case 'text': {
      const line = textLeader(shape, up, screenSigns(axis).kx);
      const label = <Label at={s(shape.p)} text={shape.text} px={px} deg={readableAngle(shape.rotation, axis)} color={textColor} style={look.text} anchor={shape.align ?? 'left'} align={asLineAlign(look.text.align) ?? 'left'} frame={shape.frame} mask={shape.mask && 'solid'} wrap={wrapWidthOf(shape)} />;
      if (!line) return label;
      // The same line and head an element tag's leader has.
      const [from, tip] = [s(line.from), s(line.tip)];
      const lineColor = selected ? '#2563eb' : base;
      return (
        <g>
          <path d={`M${from.x} ${from.y}L${tip.x} ${tip.y}`} stroke={lineColor} strokeWidth={k} fill="none" />
          <LeaderHead end={shape.leaderEnd} tip={tip} dir={{ x: tip.x - from.x, y: tip.y - from.y }} size={leaderHeadSize(mm(look.dim.arrowSize), 4 * k)} color={lineColor} />
          {label}
        </g>
      );
    }
    case 'leader': {
      const [tip, next] = [shape.pts[0], shape.pts[1] ?? shape.pts[0]];
      const a = s(tip);
      const b = s(next);
      const end = s(shape.pts[shape.pts.length - 1]);
      // The text sits beyond the end of the last segment (the one place this is decided is `leaderTextRight`).
      const textRight = leaderTextRight(shape.pts, screenSigns(axis).kx);
      const lineColor = selected ? '#2563eb' : base;
      return (
        <g>
          <path d={polyline(shape.pts, t, axis)} stroke={lineColor} strokeWidth={k} fill="none" />
          <LeaderHead end={shape.leaderEnd} tip={a} dir={{ x: a.x - b.x, y: a.y - b.y }} size={leaderHeadSize(mm(look.dim.arrowSize), 4 * k)} color={lineColor} />
          <Label at={{ x: end.x + (textRight ? 3 : -3) * k, y: end.y }} text={shape.text} px={px} deg={0} color={textColor} style={look.text} anchor={textRight ? 'left' : 'right'} align={asTextAlign(look.text.align)} shift={px * 0.35} />
        </g>
      );
    }
    case 'level': {
      const p = s(shape.p);
      const h = Math.max(px, 4 * k);
      const lineColor = selected ? '#2563eb' : base;
      const witness = witnessLine(shape);
      const wa = witness ? s(witness.a) : null;
      return (
        <g>
          {/* The thin line joining the symbol to the point it measures, while they are apart. */}
          {wa ? <path d={`M${wa.x} ${wa.y}L${p.x} ${p.y}`} stroke={lineColor} strokeWidth={0.5 * k} strokeDasharray={`${3 * k} ${2 * k}`} fill="none" /> : null}
          <g stroke={lineColor} fill="none" strokeWidth={k}>
            <path d={`M${p.x} ${p.y}L${p.x - h} ${p.y - h}L${p.x + h} ${p.y - h}Z`} fill={lineColor} fillOpacity={0.25} />
            <path d={`M${p.x - h} ${p.y}L${p.x + h * 5} ${p.y}`} />
          </g>
          <Label at={{ x: p.x + h * 1.3, y: p.y - h * 1.15 }} text={levelLabel(locale, withLevelName(shape, { levelNames }, levels))} px={px} deg={0} color={textColor} style={look.text} anchor="left" />
        </g>
      );
    }
    case 'axis': {
      // The line in its line type (dash-dot by default, paper millimetres), the label upright in each bubble.
      const lineColor = selected ? '#2563eb' : base;
      const a = s(shape.a), b = s(shape.b);
      const { bubbles, r } = axisLayout(shape);
      const rp = r * t.scale;
      const dash = dashOf(shape.lineType).map(mm).join(' ');
      return (
        <g>
          <path d={`M${a.x} ${a.y}L${b.x} ${b.y}`} stroke={lineColor} strokeWidth={0.75 * k} strokeDasharray={dash || undefined} fill="none" />
          {bubbles.map((c, i) => {
            const p = s(c);
            return (
              <g key={i}>
                {shape.bubble === 'circle'
                  ? <circle cx={p.x} cy={p.y} r={rp} stroke={lineColor} strokeWidth={k} fill="#fff" fillOpacity={0} />
                  : <rect x={p.x - rp} y={p.y - rp} width={rp * 2} height={rp * 2} stroke={lineColor} strokeWidth={k} fill="#fff" fillOpacity={0} />}
                <Label at={p} text={shape.label} px={px} deg={0} color={textColor} style={look.text} shift={px * 0.35} />
              </g>
            );
          })}
        </g>
      );
    }
    default: {
      const dim = look.dim;
      const layout = dimensionLayout(shape, dimLayoutOptions(dim, paperUnit, locale), { up, right: screenSigns(axis).kx });
      const lineColor = selected ? '#2563eb' : dim.color ?? base;
      // The straight lines in one path; an arc leader in a path of its own, which the DXF writes as one ARC (#1018), its points to
      // 0.0001 so the circle the DXF fits to them is the one they were sampled from.
      const runs = layoutRuns(layout);
      const lines = runs.straight.map((l) => polyline([l.a, l.b], t, axis)).join('');
      const size = Math.max(mm(dim.arrowSize), 3 * k);
      const heads = layout.ticks.map((tick) => {
        const p = s(tick.at);
        const q = s({ x: tick.at.x + tick.dir.x, y: tick.at.y + tick.dir.y });
        return arrowPath(dim.arrow, p, { x: q.x - p.x, y: q.y - p.y }, size);
      });
      // Above the line in the text's own (readable) frame: up there is screen-up for a horizontal
      // line and screen-left for a vertical one. Centred breaks the line under the value.
      const gap = mm(dim.textGap);
      const shift = dim.placement === 'centered' ? px * 0.35 : dim.placement === 'below' ? gap + px * 0.8 : -gap;
      // A linear dimension's points and its style's sizes, in this group's own units: the DXF writes the group as one DIMENSION (`svgToDxf`).
      const [ext, , line] = layout.lines;
      const dimTag = shape.type === 'dimension' && !runs.arc && ext && line
        ? [s(shape.a), s(shape.b), s(line.a), s(line.b)].flatMap((p) => [p.x, p.y]).concat(Math.hypot(s(ext.a).x - s(shape.a).x, s(ext.a).y - s(shape.a).y), Math.hypot(s(line.a).x - s(ext.b).x, s(line.a).y - s(ext.b).y), size, (shape.variant === 'aligned' ? 1 : 0) + (dim.arrow === 'tick' ? 2 : 0) + (dim.placement !== 'centered' ? 4 : 0)).join(' ')
        : undefined;
      // A radius, diameter or angular dimension's points: the DXF writes it as one DIMENSION too (`data-dxf-curved`, as the engine's `sheetCurved`).
      const [first, second] = layout.ticks;
      const curvedPts = (shape.type === 'angular' ? [shape.c, shape.a, shape.b, layout.textAt] : shape.type === 'radial' && first ? (shape.diameter && second ? [first.at, second.at] : [shape.c, first.at]) : []).map((p) => s(p));
      const curvedTag = (shape.type === 'angular' || shape.type === 'radial') && !runs.arc && layout.lines.length > 0 && curvedPts.length > 0
        ? [shape.type === 'angular' ? 'angular' : shape.diameter ? 'diameter' : 'radius', ...curvedPts.flatMap((p) => [p.x, p.y]), size, (dim.arrow === 'tick' ? 2 : 0) + (dim.placement !== 'centered' ? 4 : 0)].join(' ')
        : undefined;
      return (
        <g data-dxf-dimension={dimTag} data-dxf-curved={curvedTag}>
          <path d={lines} stroke={lineColor} strokeWidth={0.75 * k} fill="none" />
          {runs.arc ? <path d={polyline(runs.arc, t, axis, false, 4)} stroke={lineColor} strokeWidth={0.75 * k} fill="none" data-dxf-arc="true" /> : null}
          <path d={heads.filter((h) => !h.fill).map((h) => h.d).join('')} stroke={lineColor} strokeWidth={1.5 * k} fill="none" />
          <path d={heads.filter((h) => h.fill).map((h) => h.d).join('')} fill={lineColor} />
          <Label at={s(layout.textAt)} text={layout.label} px={px} deg={readableAngle(layout.textAngle, axis)} color={selected ? '#2563eb' : look.text.color ?? dim.color ?? base} style={look.text} anchor={layout.textAlign ?? 'center'} shift={shift} mask={shape.type === 'dimension' && shape.mask ? 'solid' : dim.placement === 'centered'} />
        </g>
      );
    }
  }
});
