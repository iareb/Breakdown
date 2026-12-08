// The storyboard as a PDF: one sheet per page (a double page on a sheet twice as wide), each
// panel drawn with its number and, by content, its shot, its text or its lettering, or left
// blank to draw on. Each sheet has a footer with the chapter and the page.

import {
  LETTER_SIZE,
  LINE_HEIGHT,
  letterPage,
  tokenize,
  word,
  wrap,
  type LetterEdits,
  type LetteredBalloon,
  type Line,
  type Token,
} from './lettering.ts'
import { helvetica, type Measure } from './metrics.ts'
import { Recorder, type Canvas, type Color, type Shape } from './canvas.ts'
import { buildPdf, PdfPage } from './pdf.ts'
import type { Page } from './script.ts'
import { leafBoxes, PAGE_SIZE, type LayoutTree } from './tree.ts'

/** What the panels show: numbers and shots, text, lettering, or only borders and numbers. */
export type StoryboardContent = 'structure' | 'text' | 'lettering' | 'blank'

/** A page with its layout, as the user left it. */
export type StoryboardPage = {
  page: Page
  tree: LayoutTree
  margin: number
  gutter: number
  letters: LetterEdits
}

/** The words the PDF prints, from the interface's strings. */
export type StoryboardLabels = {
  /** Under a panel the user added, in the structure. */
  added: string
  /** In a panel the user added, in the text. */
  addedPanel: string
  footer: (title: string, page: string) => string
}

/** A page's number as the interface shows it: `7`, or `18–19` for a double page. */
export const pageLabel = (page: Page) =>
  page.number2 != null ? `${page.number}–${page.number2}` : `${page.number}`

export type Flow = {
  lines: { line: Line; gap: number }[]
  size: number
  /** Lines were cut, the last ending in an ellipsis. */
  truncated: boolean
}

/**
 * Paragraphs flowing in a box: the size shrinks from `size` down to `minSize`, then the lines
 * that still don't fit are cut and the last one ends with "…". `gap` is the space before a
 * line that starts a paragraph.
 */
export function flowParagraphs(
  paragraphs: Token[][],
  width: number,
  height: number,
  size: number,
  minSize: number,
  measure: Measure,
): Flow {
  let f = size
  let lines: Flow['lines'] = []
  const build = () => {
    lines = []
    paragraphs.forEach((p, pi) =>
      wrap(p, width, f, measure).forEach((line, li) =>
        lines.push({ line, gap: li === 0 && pi > 0 ? 0.7 : 0 }),
      ),
    )
  }
  const total = () => lines.reduce((a, l) => a + f * LINE_HEIGHT + l.gap, 0)
  for (;;) {
    build()
    if (total() <= height || f <= minSize + 1e-9) break
    f = Math.max(minSize, f - 0.1)
  }
  let truncated = false
  if (total() > height) {
    truncated = true
    while (lines.length > 1 && total() > height) lines.pop()
    const last = lines[lines.length - 1]!.line
    const end = last[last.length - 1]
    if (end) last[last.length - 1] = { text: end.text.replace(/\s+$/, '') + '…', bold: end.bold }
  }
  return { lines, size: f, truncated }
}

const INK: Color = [0.1, 0.1, 0.1]
const GREY: Color = [0.5, 0.5, 0.5]
const WHITE: Color = [1, 1, 1]

/** The sheet of a page: A4, or two A4 side by side for a double page. */
export const sheetSize = (page: Page) => ({
  w: page.double ? PAGE_SIZE.w * 2 : PAGE_SIZE.w,
  h: PAGE_SIZE.h,
})

/** Draws one page of the storyboard on a sheet of its size: a PDF page, or the screen's recorder. */
export function drawPage(
  pdf: Canvas,
  { page, tree, margin, gutter, letters }: StoryboardPage,
  content: StoryboardContent,
  labels: StoryboardLabels,
  footer: string | null,
  measure: Measure,
) {
  const sheet = sheetSize(page)
  const inner = { x: margin, y: margin, w: sheet.w - 2 * margin, h: sheet.h - 2 * margin }
  const lettered =
    content === 'lettering' ? letterPage(page, tree, inner, gutter, letters, measure) : null
  leafBoxes(tree, inner, gutter).forEach(({ leaf, rect: r }, k) => {
    const ids = leaf.ids
    const label = ids.length ? ids.join('+') : '+'
    const tint: Color =
      content === 'blank'
        ? WHITE
        : !ids.length
          ? [0.92, 0.95, 1]
          : ids.length > 1
            ? [1, 0.97, 0.88]
            : WHITE
    pdf.rect(r.x, r.y, r.w, r.h, { stroke: INK, lineWidth: 0.5, fill: tint })
    const first = ids.length ? page.panels[ids[0]! - 1] : undefined
    if (content === 'blank') {
      pdf.text(label, r.x + 1.6, r.y + 3.8, { size: 3.2, bold: true, color: [0.62, 0.62, 0.62] })
      return
    }
    if (content === 'structure') {
      const s = Math.max(6, Math.min(38, Math.min(r.w, r.h) * 0.38))
      const cx = r.x + r.w / 2
      const baseline = r.y + r.h / 2 + s * 0.35
      pdf.text(label, cx, baseline, {
        size: s,
        bold: true,
        color: [0.2, 0.2, 0.2],
        align: 'center',
      })
      if (first?.shot)
        pdf.text(first.shot, cx, baseline + 4.2, {
          size: 2.6,
          bold: true,
          color: GREY,
          align: 'center',
        })
      if (!ids.length)
        pdf.text(labels.added, cx, baseline + 4.2, { size: 2.6, color: GREY, align: 'center' })
      return
    }
    const tab = Math.max(6, label.length * 2.3 + 3)
    pdf.rect(r.x, r.y, tab, 4.4, { fill: INK })
    pdf.text(label, r.x + tab / 2, r.y + 3.2, {
      size: 2.8,
      bold: true,
      color: WHITE,
      align: 'center',
    })
    if (content === 'text') {
      const paragraphs: Token[][] = []
      for (const id of ids) {
        const panel = page.panels[id - 1]
        if (!panel) continue
        const head = ids.length > 1 ? [word('P' + id, true)] : []
        paragraphs.push([...head, ...tokenize([{ text: panel.description, bold: false }])])
        for (const b of panel.balloons) {
          const speaker = (b.speaker || b.type).split(' ')
          paragraphs.push([
            ...speaker.map((w, i) => word(w + (i === speaker.length - 1 ? ':' : ''), true)),
            ...tokenize(b.runs),
          ])
        }
      }
      if (!ids.length) paragraphs.push(tokenize([{ text: labels.addedPanel, bold: false }]))
      const bx = r.x + 1.8
      const width = r.w - 3.6
      const height = r.h - 7.8
      if (width > 8 && height > 4) {
        const flow = flowParagraphs(paragraphs, width, height, LETTER_SIZE, 1.7, measure)
        let y = r.y + 6.4
        for (const l of flow.lines) {
          y += l.gap
          pdf.segments(l.line, bx, y + flow.size * 0.95, flow.size, { color: [0.2, 0.2, 0.2] })
          y += flow.size * LINE_HEIGHT
        }
      }
      return
    }
    for (const b of lettered?.[k]?.balloons ?? []) drawBalloon(pdf, b, r.x, r.y)
  })
  if (footer) pdf.text(footer, inner.x, sheet.h - 4.6, { size: 2.4, color: GREY })
}

/** A balloon of a panel whose top-left corner is `ox`, `oy`. */
function drawBalloon(pdf: Canvas, b: LetteredBalloon, ox: number, oy: number) {
  const { box } = b
  const x = ox + box.x
  const y = oy + box.y
  const cx = x + box.w / 2
  const cy = y + box.h / 2
  if (b.type === 'sfx') {
    pdf.segments(b.lines[0] ?? [], cx, cy + b.size * 0.35, b.size, {
      color: [0.7, 0.1, 0.1],
      align: 'center',
    })
    return
  }
  const dash = b.type === 'thought' || b.balloon.off ? [1.2, 0.9] : undefined
  if (b.ellipse) {
    if (b.tail) {
      const tx = ox + b.tail.x
      const ty = oy + b.tail.y
      const bx = Math.max(x + box.w * 0.28, Math.min(x + box.w * 0.72, tx))
      const by = y + box.h * 0.9
      if (b.type === 'thought') {
        const bubble = { fill: WHITE, stroke: INK, lineWidth: 0.3 }
        pdf.ellipse(bx + (tx - bx) * 0.45, by + (ty - by) * 0.4 + 1, 1.6, 1.3, bubble)
        pdf.ellipse(bx + (tx - bx) * 0.8, by + (ty - by) * 0.8, 0.9, 0.8, bubble)
      } else
        pdf.polygon(
          [
            [bx - 2.2, by],
            [bx + 2.2, by],
            [tx, ty],
          ],
          { fill: WHITE, stroke: INK, lineWidth: 0.35 },
        )
    }
    pdf.ellipse(cx, cy, box.w / 2, box.h / 2, { fill: WHITE, stroke: INK, lineWidth: 0.35, dash })
  } else pdf.rect(x, y, box.w, box.h, { fill: [1, 0.97, 0.84], stroke: INK, lineWidth: 0.35 })
  const lh = b.size * LINE_HEIGHT
  let ly = cy - (b.lines.length * lh) / 2
  for (const line of b.lines) {
    pdf.segments(line, cx, ly + b.size * 0.92, b.size, { align: 'center' })
    ly += lh
  }
}

/** A page as shapes for the screen: what its PDF page prints, without the footer. */
export function pageShapes(
  page: StoryboardPage,
  content: StoryboardContent,
  labels: StoryboardLabels,
  measure: Measure = helvetica,
): Shape[] {
  const recorder = new Recorder(measure)
  drawPage(recorder, page, content, labels, null, measure)
  return recorder.shapes
}

/** The storyboard of a chapter's pages as a PDF file. */
export function storyboardPdf(
  title: string,
  pages: StoryboardPage[],
  content: StoryboardContent,
  labels: StoryboardLabels,
  measure: Measure = helvetica,
): Uint8Array {
  const sheets = pages.map((p) => {
    const { w, h } = sheetSize(p.page)
    const pdf = new PdfPage(w, h, measure)
    drawPage(pdf, p, content, labels, labels.footer(title, pageLabel(p.page)), measure)
    return pdf
  })
  return buildPdf(sheets, title)
}
