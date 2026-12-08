// What a page is drawn on: the PDF writer, or a recorder that keeps the shapes for the screen.
// A page is drawn once, through this interface, so the screen shows exactly what the PDF prints.
// Millimetres from the top-left corner of the sheet.

import type { Measure } from './metrics.ts'

/** RGB, each from 0 to 1. */
export type Color = [number, number, number]

export type PaintStyle = {
  fill?: Color
  stroke?: Color
  /** Line width in mm; 0.3 when not given. */
  lineWidth?: number
  /** Dash and gap lengths in mm. */
  dash?: number[]
}

export type TextStyle = {
  /** Size in mm; 3 when not given. */
  size?: number
  bold?: boolean
  italic?: boolean
  color?: Color
  /** Where `x` is: the start of the text (the default), its centre or its end. */
  align?: 'left' | 'center' | 'right'
}

export type Segment = { text: string; bold: boolean }

export interface Canvas {
  rect(x: number, y: number, w: number, h: number, o?: PaintStyle): void
  /** An ellipse centred on `cx`, `cy` with radii `rx`, `ry`. */
  ellipse(cx: number, cy: number, rx: number, ry: number, o?: PaintStyle): void
  /** A closed polygon. */
  polygon(points: [number, number][], o?: PaintStyle): void
  /** Text on one line; `y` is its baseline. */
  text(text: string, x: number, y: number, o?: TextStyle): void
  /** A line made of pieces in different weights, from `x` or centred on it. */
  segments(
    segments: Segment[],
    x: number,
    y: number,
    size: number,
    o?: { color?: Color; align?: 'left' | 'center' },
  ): void
}

/** Where a text starts, for its alignment. */
export function textStart(
  text: string,
  x: number,
  o: TextStyle,
  measure: Measure,
): { start: number; width: number } {
  const width = measure(text, !!o.bold, o.size ?? 3)
  const start = o.align === 'center' ? x - width / 2 : o.align === 'right' ? x - width : x
  return { start, width }
}

/** `Canvas.segments` on any canvas: each piece is a text of its own. */
export function drawSegments(
  canvas: Pick<Canvas, 'text'>,
  measure: Measure,
  segments: Segment[],
  x: number,
  y: number,
  size: number,
  o: { color?: Color; align?: 'left' | 'center' } = {},
) {
  const width = segments.reduce((a, s) => a + measure(s.text, s.bold, size), 0)
  let at = o.align === 'center' ? x - width / 2 : x
  for (const s of segments) {
    canvas.text(s.text, at, y, { size, bold: s.bold, color: o.color })
    at += measure(s.text, s.bold, size)
  }
}

/** A shape as recorded, ready to draw on the screen or again on another canvas. */
export type Shape =
  | { kind: 'rect'; x: number; y: number; w: number; h: number; style: PaintStyle }
  | { kind: 'ellipse'; cx: number; cy: number; rx: number; ry: number; style: PaintStyle }
  | { kind: 'polygon'; points: [number, number][]; style: PaintStyle }
  /** `x` is where the text starts, whatever its alignment; `width` is its measured width. */
  | {
      kind: 'text'
      text: string
      x: number
      y: number
      width: number
      size: number
      bold: boolean
      italic: boolean
      color: Color
    }

/** A canvas that keeps what is drawn on it. */
export class Recorder implements Canvas {
  readonly shapes: Shape[] = []
  private readonly measure: Measure

  constructor(measure: Measure) {
    this.measure = measure
  }

  rect(x: number, y: number, w: number, h: number, style: PaintStyle = {}) {
    this.shapes.push({ kind: 'rect', x, y, w, h, style })
  }

  ellipse(cx: number, cy: number, rx: number, ry: number, style: PaintStyle = {}) {
    this.shapes.push({ kind: 'ellipse', cx, cy, rx, ry, style })
  }

  polygon(points: [number, number][], style: PaintStyle = {}) {
    this.shapes.push({ kind: 'polygon', points, style })
  }

  text(text: string, x: number, y: number, o: TextStyle = {}) {
    const { start, width } = textStart(text, x, o, this.measure)
    this.shapes.push({
      kind: 'text',
      text,
      x: start,
      y,
      width,
      size: o.size ?? 3,
      bold: !!o.bold,
      italic: !!o.italic,
      color: o.color ?? [0, 0, 0],
    })
  }

  segments(
    segments: Segment[],
    x: number,
    y: number,
    size: number,
    o: { color?: Color; align?: 'left' | 'center' } = {},
  ) {
    drawSegments(this, this.measure, segments, x, y, size, o)
  }
}

/** Draws recorded shapes again on another canvas. */
export function replay(shapes: Shape[], canvas: Canvas) {
  for (const s of shapes) {
    if (s.kind === 'rect') canvas.rect(s.x, s.y, s.w, s.h, s.style)
    else if (s.kind === 'ellipse') canvas.ellipse(s.cx, s.cy, s.rx, s.ry, s.style)
    else if (s.kind === 'polygon') canvas.polygon(s.points, s.style)
    else
      canvas.text(s.text, s.x, s.y, {
        size: s.size,
        bold: s.bold,
        italic: s.italic,
        color: s.color,
      })
  }
}
