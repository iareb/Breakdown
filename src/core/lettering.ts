// Lettering: the balloons, captions and sound effects of the script placed in their panels, to
// see whether there is room and in what order they read. The program doesn't draw: balloons are
// ellipses, captions boxes, sound effects large text. Placement is automatic, in script order,
// and the user's edits (position, size, tail, type) override it balloon by balloon.

import type { Measure } from './metrics.ts'
import type { Balloon, BalloonType, Page } from './script.ts'
import { leafBoxes, type LayoutTree, type Rect } from './tree.ts'
import type { DocxRun } from './docx.ts'

/** A piece of a line in one weight. */
export type Segment = { text: string; bold: boolean }

/** A word, in pieces when only part of it is bold. */
export type Token = Segment[]

export type Line = Segment[]

/** Line height, as a multiple of the type size. */
export const LINE_HEIGHT = 1.22

/** The type size of balloons in mm, before shrinking to fit. */
export const LETTER_SIZE = 3

/** The smallest type size a balloon shrinks to, in mm. */
export const MIN_LETTER_SIZE = 2

/** A text split into words; bold kept, spaces dropped. */
export function tokenize(runs: Pick<DocxRun, 'text' | 'bold'>[]): Token[] {
  const out: Token[] = []
  let current: Token | null = null
  for (const run of runs) {
    for (const piece of run.text.split(/(\s+)/)) {
      if (piece === '') continue
      if (/^\s+$/.test(piece)) {
        current = null
        continue
      }
      if (!current) {
        current = []
        out.push(current)
      }
      current.push({ text: piece, bold: run.bold })
    }
  }
  return out
}

/** A one-piece word. */
export const word = (text: string, bold = false): Token => [{ text, bold }]

const tokenWidth = (token: Token, size: number, measure: Measure) =>
  token.reduce((a, s) => a + measure(s.text, s.bold, size), 0)

/** Words broken into lines no wider than `width` (a longer word stays alone on its line). */
export function wrap(tokens: Token[], width: number, size: number, measure: Measure): Line[] {
  const lines: Line[] = []
  let line: Line = []
  let lineWidth = 0
  const space = measure(' ', false, size)
  const push = () => {
    if (line.length) lines.push(line)
    line = []
    lineWidth = 0
  }
  for (const token of tokens) {
    const w = tokenWidth(token, size, measure)
    if (line.length && lineWidth + space + w > width) push()
    if (line.length) {
      line[line.length - 1]!.text += ' '
      lineWidth += space + w
    } else lineWidth = w
    for (const s of token) {
      const last = line[line.length - 1]
      if (last && last.bold === s.bold) last.text += s.text
      else line.push({ text: s.text, bold: s.bold })
    }
  }
  push()
  return lines.length ? lines : [[]]
}

export type Fit = { lines: Line[]; size: number; overflow: boolean }

/** A text in a box: the size shrinks from `size` until the lines fit, down to `minSize`. */
export function fitText(
  runs: Pick<DocxRun, 'text' | 'bold'>[],
  width: number,
  height: number,
  size: number,
  measure: Measure,
  minSize = 2,
): Fit {
  const tokens = tokenize(runs)
  let f = size
  for (;;) {
    const lines = wrap(tokens, width, f, measure)
    const need = lines.length * f * LINE_HEIGHT
    if (need <= height || f <= minSize + 1e-9)
      return { lines, size: f, overflow: need > height + 1e-6 }
    f = Math.max(minSize, f - 0.15)
  }
}

/**
 * Where a balloon sits in its panel, in fractions of the panel's width and height from its
 * top-left corner. The tail points at `tailX`, `tailY`, `null` for balloons without one.
 */
export type BalloonPlace = {
  x: number
  y: number
  w: number
  h: number
  tailX: number | null
  tailY: number | null
}

/** What the user changed on a balloon; the rest comes from automatic placement. */
export type LetterEdit = Partial<BalloonPlace> & { type?: BalloonType }

/** The user's edits on a page, by balloon key. */
export type LetterEdits = Record<string, LetterEdit>

/** A balloon's key on its page: the panel's position (1 is the first) and the balloon's index. */
export const balloonKey = (panel: number, index: number) => `${panel}.${index}`

type Item = { key: string; balloon: Balloon }

/**
 * Automatic placement of a panel's balloons, `w` by `h` mm: in script order, top to bottom;
 * speakers alternate left and right, captions and narration go left, sound effects in the
 * middle. When they don't fit, the text gets smaller, down to `MIN_LETTER_SIZE`; past that
 * they leave the panel, and the checks say so.
 */
export function autoPlace(
  items: Item[],
  w: number,
  h: number,
  measure: Measure,
): Record<string, BalloonPlace> {
  const pad = Math.max(2, 0.035 * Math.min(w, h))
  const usable = w - 2 * pad
  type Box = { key: string; type: BalloonType; x: number; y: number; w: number; h: number }
  type Placed = Box & { side: 'left' | 'right' | null }
  let boxes: Placed[] = []
  for (let step = 0; ; step++) {
    const f = Math.max(MIN_LETTER_SIZE, LETTER_SIZE * (1 - 0.05 * step))
    boxes = []
    let side: 'left' | 'right' | null = null
    let lastSpeaker: string | null = null
    // The highest y for a box: below every box it shares a band of the panel with. Balloons on
    // opposite sides may overlap a little vertically.
    const placeY = (x: number, bw: number, bh: number) => {
      let y = pad
      for (const b of boxes) {
        const overlap = Math.min(x + bw, b.x + b.w) - Math.max(x, b.x)
        const allow = overlap > 0.1 * Math.min(bw, b.w) ? 0 : 0.2 * Math.min(bh, b.h)
        y = Math.max(y, b.y + b.h - allow + 1)
      }
      return y
    }
    for (const { key, balloon } of items) {
      const chars = Math.max(1, balloon.text.length)
      if (balloon.type === 'caption' || balloon.type === 'narration') {
        const tw = Math.min(usable * 0.86 - 3, Math.max(14, Math.sqrt(chars) * f * 1.9))
        const fit = fitText(balloon.runs, tw, 1e9, f, measure, f)
        const bh = fit.lines.length * f * LINE_HEIGHT + 3
        const bw = tw + 3
        boxes.push({
          key,
          type: balloon.type,
          x: pad,
          y: placeY(pad, bw, bh),
          w: bw,
          h: bh,
          side: null,
        })
      } else if (balloon.type === 'sfx') {
        const fs = f * 2.3
        const tw = Math.min(usable, measure(balloon.text.toUpperCase(), true, fs) + 2)
        const bh = fs * 1.35
        const x = pad + (usable - tw) / 2
        boxes.push({ key, type: 'sfx', x, y: placeY(x, tw, bh), w: tw, h: bh, side: null })
      } else {
        if (balloon.speaker !== lastSpeaker) {
          side = side === 'left' ? 'right' : 'left'
          lastSpeaker = balloon.speaker
        }
        const tw = Math.min(usable * 0.6, Math.max(13, Math.sqrt(chars) * f * 1.7))
        const fit = fitText(balloon.runs, tw, 1e9, f, measure, f)
        const th = fit.lines.length * f * LINE_HEIGHT
        const bw = tw / 0.74
        const bh = th / 0.62 + 1.5
        const x = side === 'left' ? pad + usable * 0.02 : pad + usable - bw - usable * 0.02
        boxes.push({ key, type: balloon.type, x, y: placeY(x, bw, bh), w: bw, h: bh, side })
      }
    }
    const bottom = boxes.reduce((m, b) => Math.max(m, b.y + b.h), 0)
    if (bottom <= h - pad + 1e-6 || f === MIN_LETTER_SIZE) break
  }
  const out: Record<string, BalloonPlace> = {}
  for (const b of boxes) {
    const tail = b.type === 'dialogue' || b.type === 'thought'
    out[b.key] = {
      x: b.x / w,
      y: b.y / h,
      w: b.w / w,
      h: b.h / h,
      tailX: tail ? (b.side === 'left' ? b.x + b.w * 0.35 : b.x + b.w * 0.65) / w : null,
      tailY: tail ? Math.min(h - pad / 2, b.y + b.h + Math.min(7, h * 0.08)) / h : null,
    }
  }
  return out
}

/** A balloon ready to show: its box and tail in mm from the panel's top-left, its lines. */
export type LetteredBalloon = {
  key: string
  balloon: Balloon
  /** The script's type, or the one the user chose. */
  type: BalloonType
  place: BalloonPlace
  box: Rect
  /** Dialogue and thought are ellipses, the rest boxes (or bare text, for sound effects). */
  ellipse: boolean
  tail: { x: number; y: number } | null
  /** Sound effects are one bold line in capitals. */
  lines: Line[]
  size: number
  /** The text doesn't fit even at the smallest size. */
  overflow: boolean
}

export type PanelLetters = { rect: Rect; path: number[]; balloons: LetteredBalloon[] }

/** Every panel of a layout with its balloons, placed automatically or as the user left them. */
export function letterPage(
  page: Page,
  tree: LayoutTree,
  inner: Rect,
  gutter: number,
  edits: LetterEdits,
  measure: Measure,
): PanelLetters[] {
  return leafBoxes(tree, inner, gutter).map(({ leaf, rect, path }) => {
    const { w, h } = rect
    const items: Item[] = []
    for (const id of leaf.ids)
      page.panels[id - 1]?.balloons.forEach((balloon, j) =>
        items.push({ key: balloonKey(id, j), balloon }),
      )
    if (!items.length) return { rect, path, balloons: [] }
    const auto = autoPlace(items, w, h, measure)
    const balloons = items.map(({ key, balloon }): LetteredBalloon => {
      const { type: editedType, ...editedPlace } = edits[key] ?? {}
      const place = { ...auto[key]!, ...editedPlace }
      const type = editedType ?? balloon.type
      const box = { x: place.x * w, y: place.y * h, w: place.w * w, h: place.h * h }
      const base = { key, balloon, type, place, box }
      if (type === 'sfx') {
        const text = balloon.text.toUpperCase()
        let f = Math.min(8, box.h / 1.35)
        while (f > MIN_LETTER_SIZE && measure(text, true, f) > box.w) f -= 0.2
        const overflow = measure(text, true, f) > box.w + 0.5
        return {
          ...base,
          ellipse: false,
          tail: null,
          lines: [[{ text, bold: true }]],
          size: f,
          overflow,
        }
      }
      const ellipse = type === 'dialogue' || type === 'thought'
      const textBox = ellipse
        ? { w: box.w * 0.74, h: box.h * 0.62 }
        : { w: box.w - 3, h: box.h - 2 }
      const fit = fitText(balloon.runs, textBox.w, textBox.h, LETTER_SIZE, measure, MIN_LETTER_SIZE)
      const tail =
        ellipse && place.tailX != null && place.tailY != null
          ? { x: place.tailX * w, y: place.tailY * h }
          : null
      return { ...base, ellipse, tail, lines: fit.lines, size: fit.size, overflow: fit.overflow }
    })
    return { rect, path, balloons }
  })
}

/** The edits that still point at a balloon of the page, after a reload. */
export function keepValidEdits(edits: LetterEdits, page: Page): LetterEdits {
  const out: LetterEdits = {}
  for (const [key, edit] of Object.entries(edits)) {
    const m = /^(\d+)\.(\d+)$/.exec(key)
    if (!m) continue
    const panel = page.panels[Number(m[1]) - 1]
    if (panel && Number(m[2]) < panel.balloons.length) out[key] = edit
  }
  return out
}

/**
 * Fixes a panel's balloons where they are now, so they stay put when the panel changes: each
 * balloon without an edit gets its automatic place as one.
 */
export function freezePlaces(edits: LetterEdits, panel: PanelLetters): LetterEdits {
  const out = { ...edits }
  for (const b of panel.balloons) if (!out[b.key]) out[b.key] = { ...b.place }
  return out
}

export type LetterIssue =
  /** The text doesn't fit even at the smallest size. */
  | { kind: 'overflow'; key: string }
  /** The balloon leaves the panel. */
  | { kind: 'outside'; key: string }
  /** The balloons cover more than half of the panel. */
  | { kind: 'crowded'; percent: number }
  | { kind: 'overlap'; keys: [string, string] }
  /** `keys[1]` reads before `keys[0]`, though the script has it after. At most two are given. */
  | { kind: 'order'; keys: [string, string] }

/** Reading order of two boxes: by row (centres closer than half the smaller height), then by x. */
export function readingOrder(a: Rect, b: Rect): number {
  const ay = a.y + a.h / 2
  const by = b.y + b.h / 2
  return Math.abs(ay - by) < 0.5 * Math.min(a.h, b.h) ? a.x - b.x : ay - by
}

/** The checks of one panel, `w` by `h` mm: room, borders, overlaps, reading order. */
export function checkLetters(balloons: LetteredBalloon[], w: number, h: number): LetterIssue[] {
  const issues: LetterIssue[] = []
  for (const b of balloons) {
    if (b.overflow) issues.push({ kind: 'overflow', key: b.key })
    const r = b.box
    if (r.x < -0.5 || r.y < -0.5 || r.x + r.w > w + 0.5 || r.y + r.h > h + 0.5)
      issues.push({ kind: 'outside', key: b.key })
  }
  let covered = 0
  for (const b of balloons) covered += b.box.w * b.box.h * (b.ellipse ? 0.785 : 1)
  if (balloons.length && covered / (w * h) > 0.5)
    issues.push({ kind: 'crowded', percent: Math.round((covered / (w * h)) * 100) })
  for (let i = 0; i < balloons.length; i++)
    for (let j = i + 1; j < balloons.length; j++) {
      const a = balloons[i]!.box
      const b = balloons[j]!.box
      const ox = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)
      const oy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y)
      if (ox > 0 && oy > 0 && ox * oy > 0.08 * Math.min(a.w * a.h, b.w * b.h))
        issues.push({ kind: 'overlap', keys: [balloons[i]!.key, balloons[j]!.key] })
    }
  let order = 0
  for (let i = 0; i < balloons.length; i++)
    for (let j = i + 1; j < balloons.length; j++)
      if (readingOrder(balloons[i]!.box, balloons[j]!.box) > 0 && order++ < 2)
        issues.push({ kind: 'order', keys: [balloons[i]!.key, balloons[j]!.key] })
  return issues
}
