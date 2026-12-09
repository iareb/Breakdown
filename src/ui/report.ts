// The import report as the interface shows it: what was read, the warnings, the layout hints and
// the note sentences that give none, each with its page. Plain data with its sentences already
// written, so the component only lays it out, and this module can be tested on its own.

import { describeHint } from '../core/hints.ts'
import { chapterCounts, type OpenScript } from '../core/load.ts'
import type { PageWork } from '../core/reload.ts'
import type { BalloonType, ImportWarning, Page } from '../core/script.ts'
import { buildSpreads } from '../core/spreads.ts'
import { pageLabel } from '../core/storyboard.ts'
import { shownLayout } from '../core/work.ts'
import { strings } from '../strings.ts'

/** A page of the chapter: its index, to open it, and its label (`7`, `18–19`). */
export type PageRef = { index: number; label: string }

export type Followed = 'yes' | 'partly' | 'no' | 'unused'

export type Report = {
  numbers: { value: string; label: string; warn: boolean }[]
  /** Sentences about what was read beyond the numbers. */
  read: string[]
  doubles: { page: PageRef; text: string }[]
  /** `page` is `null` for what comes before the first page. */
  warnings: { page: PageRef | null; text: string }[]
  hints: { page: PageRef; meaning: string; sentence: string; where: string; followed: Followed }[]
  unrecognized: { page: PageRef; sentence: string }[]
}

const TYPES: BalloonType[] = ['dialogue', 'thought', 'caption', 'narration', 'sfx']

const ref = (pages: Page[], index: number): PageRef => ({
  index,
  label: pageLabel(pages[index]!),
})

/** The page a warning points at, by its number (a double page also answers to its second). */
function warningPage(pages: Page[], warning: ImportWarning): PageRef | null {
  if (!('page' in warning) || warning.page == null) return null
  const n = warning.page
  const index = pages.findIndex((p) => p.number === n || p.number2 === n)
  return index < 0 ? null : ref(pages, index)
}

function warningText(warning: ImportWarning): string {
  const text = strings.warning[warning.kind] as (w: ImportWarning) => string
  return text(warning)
}

/**
 * The report of an open script. `work` is each page's layout or chosen proposal (the first when
 * missing): the hints are said to be followed or not by the layout shown.
 */
export function buildReport(script: OpenScript, work: PageWork[] = []): Report {
  const { chapter } = script
  const { pages } = chapter
  const s = strings.report
  const counts = chapterCounts(chapter)

  const byType = new Map<BalloonType, number>()
  let orphans = 0
  let unlabeled = 0
  for (const page of pages) {
    orphans += page.orphanBalloons.length
    for (const b of [...page.orphanBalloons, ...page.panels.flatMap((p) => p.balloons)]) {
      byType.set(b.type, (byType.get(b.type) ?? 0) + 1)
      if (b.unlabeled) unlabeled++
    }
  }

  const hints: Report['hints'] = []
  const unrecognized: Report['unrecognized'] = []
  pages.forEach((page, i) => {
    const layout = shownLayout(script, i, work[i])
    for (const hint of page.hints) {
      const result = layout?.hints.find((r) => r.hint === hint)
      const followed: Followed = !result
        ? 'unused'
        : result.satisfied >= 0.999
          ? 'yes'
          : result.satisfied > 0
            ? 'partly'
            : 'no'
      hints.push({
        page: ref(pages, i),
        meaning: describeHint(hint, strings.hint),
        sentence: hint.sentence,
        where: hint.panel == null ? s.inNotes : s.inPanel(hint.panel),
        followed,
      })
    }
    for (const sentence of page.unrecognizedNotes)
      unrecognized.push({ page: ref(pages, i), sentence })
  })
  const scored = hints.filter((h) => h.followed !== 'unused')
  const undeclared = pages.filter((p) => p.declaredPanels == null).length

  // A double page is a printed spread only where the spreads put it across both sides
  const printed = new Set(
    buildSpreads(pages).flatMap((sp) => (sp.kind === 'double' && sp.aligned ? [sp.page] : [])),
  )
  const doubles = pages.flatMap((page, i) =>
    page.double || page.splash
      ? [
          {
            page: ref(pages, i),
            text: page.splash ? s.splash : printed.has(i) ? s.double : s.doubleOwnSpread,
          },
        ]
      : [],
  )

  const types = TYPES.filter((t) => byType.get(t))
  return {
    numbers: [
      { value: String(counts.pages), label: s.numbers.pages(counts.pages), warn: false },
      { value: String(counts.panels), label: s.numbers.panels(counts.panels), warn: false },
      { value: String(counts.balloons), label: s.numbers.balloons(counts.balloons), warn: false },
      {
        value: scored.length
          ? `${scored.filter((h) => h.followed === 'yes').length}/${scored.length}`
          : '–',
        label: s.numbers.hintsFollowed,
        warn: scored.some((h) => h.followed !== 'yes'),
      },
      { value: String(undeclared), label: s.numbers.undeclared, warn: false },
      {
        value: String(counts.warnings),
        label: s.numbers.warnings(counts.warnings),
        warn: counts.warnings > 0,
      },
    ],
    read: [
      types.length ? types.map((t) => s.balloonTypes[t](byType.get(t)!)).join(' · ') : s.noBalloons,
      ...(chapter.emptyParagraphs ? [s.emptyParagraphs(chapter.emptyParagraphs)] : []),
      ...(orphans ? [s.orphanBalloons(orphans)] : []),
      ...(unlabeled ? [s.unlabeledBalloons(unlabeled)] : []),
      ...(undeclared ? [s.undeclaredNote] : []),
    ],
    doubles,
    warnings: chapter.warnings.map((w) => ({ page: warningPage(pages, w), text: warningText(w) })),
    hints,
    unrecognized,
  }
}
