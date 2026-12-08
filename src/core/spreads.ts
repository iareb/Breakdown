// Spreads: the pages as the printed comic shows them, page 1 alone on the right, then 2–3, 4–5…
// A double page fills a whole spread when it starts on an even page (a real printed spread);
// one that starts on an odd page can't be printed as one and gets a spread of its own.

import type { Page } from './script.ts'

export type Spread =
  /**
   * Two facing pages. `left` and `right` are indexes into the chapter's pages, `null` for an
   * empty side (page 1's left, a page missing from the script); the numbers are the printed
   * page numbers of the two sides, `null` where there is no printed page.
   */
  | {
      kind: 'pair'
      left: number | null
      right: number | null
      leftNumber: number | null
      rightNumber: number | null
    }
  /** A double page across both sides; `aligned` when it is a real printed spread (even + odd). */
  | {
      kind: 'double'
      page: number
      aligned: boolean
      leftNumber: number | null
      rightNumber: number | null
    }

/** The chapter's pages as printed spreads, in order. */
export function buildSpreads(pages: Page[]): Spread[] {
  const at = new Map<number, number>()
  pages.forEach((p, i) => {
    at.set(p.number, i)
    if (p.number2 !== null && !at.has(p.number2)) at.set(p.number2, i)
  })
  const last = pages.reduce((m, p) => Math.max(m, p.number2 ?? p.number), 0)
  const used = new Set<number>()
  const out: Spread[] = []

  for (let k = 0; 2 * k <= last; k++) {
    const leftNumber = k === 0 ? null : 2 * k
    const rightNumber = 2 * k + 1 <= last ? 2 * k + 1 : null
    let left = leftNumber === null ? null : (at.get(leftNumber) ?? null)
    let right = rightNumber === null ? null : (at.get(rightNumber) ?? null)
    // A side already covered by a double page that started before it
    let leftCovered = false
    let rightCovered = false
    if (left !== null && used.has(left)) {
      left = null
      leftCovered = true
    }
    if (right !== null && used.has(right)) {
      right = null
      rightCovered = true
    }

    if (left !== null && left === right) {
      used.add(left)
      out.push({ kind: 'double', page: left, aligned: true, leftNumber, rightNumber })
      continue
    }
    if (right !== null && pages[right].double && left !== right) {
      // A double page starting on an odd page: not a printed spread, so it gets its own
      if (left !== null) {
        used.add(left)
        out.push({ kind: 'pair', left, right: null, leftNumber, rightNumber: null })
      }
      used.add(right)
      out.push({ kind: 'double', page: right, aligned: false, leftNumber: null, rightNumber })
      continue
    }
    if (left !== null) used.add(left)
    if (right !== null) used.add(right)
    if (left === null && right === null && leftNumber === null && rightNumber === null) continue
    out.push({
      kind: 'pair',
      left,
      right,
      leftNumber: leftCovered ? null : leftNumber,
      rightNumber: rightCovered ? null : rightNumber,
    })
  }
  return out
}

/** Where the reader turns the page: the pages before and after each turn, by index. */
export type PageTurns = {
  /** Pages whose last panel is read just before turning. */
  before: Set<number>
  /** Pages whose first panel is read just after turning. */
  after: Set<number>
}

/** The page turns between spreads: the right side (or the double page) before, the left after. */
export function pageTurns(spreads: Spread[]): PageTurns {
  const before = new Set<number>()
  const after = new Set<number>()
  spreads.forEach((s, i) => {
    const out = s.kind === 'double' ? s.page : (s.right ?? s.left)
    const into = s.kind === 'double' ? s.page : (s.left ?? s.right)
    if (out !== null && i < spreads.length - 1) before.add(out)
    if (into !== null && i > 0) after.add(into)
  })
  return { before, after }
}
