// From the paragraphs of a script to its chapter: title and author, then pages with their notes,
// panels and balloons, then the checks of the import report. The structure in the file right now
// is what counts: empty paragraphs are skipped, and a page without a declared count is normal.

import { classify, detectShot } from './classify.ts'
import type { DocxBlock } from './docx.ts'
import { extractHints } from './hints.ts'
import type { Chapter, ImportWarning, Page, Panel } from './script.ts'

const DOUBLE_LINE = /\bDOPPIA SPLASH PAGE\b/
const SPLASH_LINE = /\bSPLASH PAGE\b/

/** The chapter in a script's paragraphs. Never throws: what doesn't fit becomes a warning. */
export function parseScript(blocks: DocxBlock[]): Chapter {
  const chapter: Chapter = { title: '', author: '', pages: [], warnings: [], emptyParagraphs: 0 }
  const warnings: ImportWarning[] = []
  let page: Page | null = null
  let panel: Panel | null = null
  let preface = 0

  for (const block of blocks) {
    const line = classify(block)
    if (!page && (line.kind === 'panel' || line.kind === 'balloon' || line.kind === 'text')) {
      // Title and author are the first two paragraphs; anything else before page 1 is reported
      const text =
        block.kind === 'paragraph'
          ? block.runs
              .map((r) => r.text)
              .join('')
              .replace(/\u00a0/g, ' ')
              .trim()
          : ''
      if (preface === 0) chapter.title = text
      else if (preface === 1) chapter.author = text
      else warnings.push({ kind: 'text-before-first-page', text })
      preface++
      continue
    }
    switch (line.kind) {
      case 'empty':
        chapter.emptyParagraphs++
        break
      case 'table':
        warnings.push({ kind: 'table', page: page?.number ?? null })
        break
      case 'end':
        break
      case 'heading':
        if (!line.heading) {
          warnings.push({
            kind: 'unrecognized-heading',
            page: page?.number ?? null,
            text: line.text.trim(),
          })
          break
        }
        page = {
          ...line.heading,
          heading: line.text.trim(),
          notes: [],
          panels: [],
          orphanBalloons: [],
          double: false,
          splash: false,
          hints: [],
          unrecognizedNotes: [],
        }
        chapter.pages.push(page)
        panel = null
        break
      case 'panel':
        if (!page) break
        panel = { number: line.number, description: line.description, shot: null, balloons: [] }
        page.panels.push(panel)
        break
      case 'balloon':
        if (!page) break
        if (panel) {
          panel.balloons.push(line.balloon)
        } else {
          page.orphanBalloons.push(line.balloon)
          warnings.push({ kind: 'orphan-balloon', page: page.number, text: line.balloon.text })
        }
        break
      case 'text':
        if (!page) break
        if (!panel || line.layout) page.notes.push(line.text)
        else panel.description += (panel.description ? '\n' : '') + line.text
        break
    }
  }

  // Checks come after a page's own warnings found while reading, page by page
  for (const p of chapter.pages) {
    warnings.push(...checkPage(p))
    for (const panel of p.panels) panel.shot = detectShot(panel.description)
    const { hints, unrecognized } = extractHints(
      p.notes,
      p.panels.map((panel) => panel.description),
    )
    p.hints = hints
    p.unrecognizedNotes = unrecognized
  }
  chapter.warnings = sortByPage(warnings, chapter.pages)
  return chapter
}

/** Settles a page's double and splash signals and returns its warnings. */
function checkPage(page: Page): ImportWarning[] {
  const out: ImportWarning[] = []
  const n = page.panels.length
  const numbers = page.panels.map((p) => p.number)

  if (numbers.some((v, i) => v !== i + 1))
    out.push({ kind: 'numbering-gap', page: page.number, numbers })
  if (page.declaredPanels !== null && page.declaredPanels !== n)
    out.push({ kind: 'count-mismatch', page: page.number, declared: page.declaredPanels, found: n })
  if (n === 0) out.push({ kind: 'no-panels', page: page.number })

  const text = [...page.notes, ...page.panels.map((p) => p.description)].join('\n')
  const headingDouble = page.number2 !== null
  const lineDouble = DOUBLE_LINE.test(text)
  page.double = headingDouble || lineDouble
  page.splash = !page.double && SPLASH_LINE.test(text)

  if (headingDouble && !lineDouble)
    out.push({ kind: 'double-heading-without-line', page: page.number })
  if (!headingDouble && lineDouble)
    out.push({ kind: 'double-line-without-heading', page: page.number })
  // A printed spread is an even page on the left and the next odd page on the right
  if (page.number2 !== null && !(page.number % 2 === 0 && page.number2 === page.number + 1))
    out.push({ kind: 'not-a-print-spread', page: page.number, number2: page.number2 })
  if ((page.double || page.splash) && n > 1)
    out.push({ kind: 'splash-with-several-panels', page: page.number, panels: n })
  return out
}

/** Warnings in page order (those before page 1 first), keeping their order within a page. */
function sortByPage(warnings: ImportWarning[], pages: Page[]): ImportWarning[] {
  const order = new Map(pages.map((p, i) => [p.number, i]))
  const rank = (w: ImportWarning) => {
    const page = 'page' in w ? w.page : null
    return page === null ? -1 : (order.get(page) ?? -1)
  }
  return warnings
    .map((w, i) => ({ w, i, r: rank(w) }))
    .sort((a, b) => a.r - b.r || a.i - b.i)
    .map((x) => x.w)
}
