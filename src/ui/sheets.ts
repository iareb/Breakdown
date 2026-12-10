// The pages as the screen shows them: each drawn from the layout it shows, as its PDF page prints
// it, with the marks the grid puts on it; and the printed spreads, with the panels read last
// before a page turn and first after it. Plain data, so the components only lay it out.

import type { Shape } from '../core/canvas.ts'
import type { OpenScript } from '../core/load.ts'
import type { PageWork } from '../core/reload.ts'
import { buildSpreads, pageTurns } from '../core/spreads.ts'
import { pageLabel, pageShapes, sheetSize, type StoryboardContent } from '../core/storyboard.ts'
import { leafBoxes, type Rect } from '../core/tree.ts'
import { shownLayout } from '../core/work.ts'
import { strings } from '../strings.ts'
import { differences } from './details.ts'
import type { Report } from './report.ts'

export type Sheet = {
  index: number
  label: string
  /** Millimetres. */
  w: number
  h: number
  double: boolean
  panels: number
  /** `null` for a page without panels. */
  shapes: Shape[] | null
  /** The first and last panels in reading order, mm; `null` without panels. */
  first: Rect | null
  last: Rect | null
}

/** A page drawn with the layout it shows: the user's, or the chosen proposal. */
export function drawSheet(
  script: OpenScript,
  index: number,
  content: StoryboardContent,
  work?: PageWork,
): Sheet {
  const page = script.chapter.pages[index]!
  const layout = shownLayout(script, index, work)
  const { w, h } = sheetSize(page)
  const sheet = { index, label: pageLabel(page), w, h, double: page.double }
  if (!layout) return { ...sheet, panels: 0, shapes: null, first: null, last: null }
  const { tree, inner, margin, gutter } = layout
  const boxes = leafBoxes(tree, inner, gutter)
  return {
    ...sheet,
    panels: page.panels.length,
    shapes: pageShapes({ page, tree, margin, gutter, letters: {} }, content, strings.storyboard),
    first: boxes[0]!.rect,
    last: boxes[boxes.length - 1]!.rect,
  }
}

/** Every page drawn with the layout it shows; a page without work shows its first proposal. */
export const drawSheets = (
  script: OpenScript,
  content: StoryboardContent,
  work: PageWork[] = [],
): Sheet[] => script.chapter.pages.map((_, i) => drawSheet(script, i, content, work[i]))

export type Mark = { text: string; title: string; tone: 'plain' | 'info' | 'good' | 'warn' }

/** The marks on each page of the grid: edited or not, what kind of page, hints, warnings. */
export function pageMarks(script: OpenScript, report: Report, work: PageWork[] = []): Mark[][] {
  const m = strings.marks
  return script.chapter.pages.map((page, i) => {
    const hints = report.hints.filter((h) => h.page.index === i)
    const unfollowed = hints.filter((h) => h.followed === 'no' || h.followed === 'partly')
    const warnings = report.warnings.filter((w) => w.page?.index === i)
    const marks: Mark[] = []
    if (work[i]?.layout) marks.push({ text: m.edited, title: m.editedTitle, tone: 'good' })
    const { margin = null, gutter = null } = work[i] ?? {}
    if (margin !== null || gutter !== null)
      marks.push({ text: m.frame, title: m.frameTitle(margin, gutter), tone: 'good' })
    const differs = differences(work[i]?.layout)
    if (differs.length) marks.push({ text: m.differs, title: differs.join('\n'), tone: 'plain' })
    if (page.double) marks.push({ text: m.double, title: '', tone: 'info' })
    if (page.splash) marks.push({ text: m.splash, title: '', tone: 'info' })
    if (hints.length)
      marks.push({ text: m.hints(hints.length), title: m.hintsTitle, tone: 'plain' })
    if (unfollowed.length)
      marks.push({
        text: m.notFollowed(unfollowed.length),
        title: m.notFollowedTitle,
        tone: 'warn',
      })
    if (warnings.length)
      marks.push({
        text: m.warnings(warnings.length),
        title: warnings.map((w) => w.text).join('\n'),
        tone: 'warn',
      })
    return marks
  })
}

/** A side of a spread: a page of the chapter, or an empty side with what it is. */
export type Side = { kind: 'page'; index: number } | { kind: 'blank'; text: string }

export type SpreadView = {
  label: string
  /** A double page starting on an odd page, which print can't show across a spread. */
  notPrinted: boolean
  sides: Side[]
  /** Another spread follows: the reader turns the page. */
  turn: boolean
}

export type SpreadsView = {
  spreads: SpreadView[]
  /** Pages whose last panel comes before a page turn, and pages whose first comes after one. */
  before: Set<number>
  after: Set<number>
}

export function spreadsView(script: OpenScript): SpreadsView {
  const { pages } = script.chapter
  const s = strings.spreads
  const spreads = buildSpreads(pages)
  const side = (index: number | null, number: number | null, empty: string): Side =>
    index !== null
      ? { kind: 'page', index }
      : { kind: 'blank', text: number === null ? empty : s.missing(number) }
  return {
    ...pageTurns(spreads),
    spreads: spreads.map((sp, i) => ({
      label:
        sp.kind === 'double'
          ? s.double(pageLabel(pages[sp.page]!))
          : s.pair(sp.leftNumber, sp.rightNumber),
      notPrinted: sp.kind === 'double' && !sp.aligned,
      sides:
        sp.kind === 'double'
          ? [{ kind: 'page', index: sp.page }]
          : [
              side(sp.left, sp.leftNumber, i === 0 ? s.insideCover : s.emptySide),
              side(
                sp.right,
                sp.rightNumber,
                i === spreads.length - 1 ? s.insideBackCover : s.emptySide,
              ),
            ],
      turn: i < spreads.length - 1,
    })),
  }
}
