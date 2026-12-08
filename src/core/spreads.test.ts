import { describe, expect, it } from 'vitest'
import { writeDocx } from '../../scripts/docx.ts'
import { fixtureScripts } from '../../scripts/fixtures.ts'
import { readDocx } from './docx.ts'
import { parseScript } from './parse.ts'
import type { Page } from './script.ts'
import { buildSpreads, pageTurns } from './spreads.ts'

const [basic, , conflicts] = await Promise.all(
  fixtureScripts().map(async (s) => parseScript(await readDocx(writeDocx(s)))),
)

const pair = (
  left: number | null,
  right: number | null,
  leftNumber: number | null,
  rightNumber: number | null,
) => ({ kind: 'pair', left, right, leftNumber, rightNumber })

const double = (
  page: number,
  aligned: boolean,
  leftNumber: number | null,
  rightNumber: number | null,
) => ({ kind: 'double', page, aligned, leftNumber, rightNumber })

describe('buildSpreads', () => {
  it('puts page 1 alone on the right and a double page on its own spread', () => {
    // Pages 1, 2, 3, 4, 5, 6–7, 8, 9, 10 (indexes 0 to 8)
    expect(buildSpreads(basic.pages)).toEqual([
      pair(null, 0, null, 1),
      pair(1, 2, 2, 3),
      pair(3, 4, 4, 5),
      double(5, true, 6, 7),
      pair(6, 7, 8, 9),
      pair(8, null, 10, null),
    ])
  })

  it('gives double pages that start on an odd page a spread of their own', () => {
    // Pages 1, 2, 3, 4, 5–6, 7 (double by its line only), 8–9, 10, 11, 12–13
    expect(buildSpreads(conflicts.pages)).toEqual([
      pair(null, 0, null, 1),
      pair(1, 2, 2, 3),
      pair(3, null, 4, null),
      double(4, false, null, 5),
      double(5, false, null, 7),
      double(6, true, 8, 9),
      pair(7, 8, 10, 11),
      double(9, true, 12, 13),
    ])
  })

  it('leaves a gap where the script skips a page', () => {
    const page = (number: number) => ({ number, number2: null, double: false }) as Page
    expect(buildSpreads([page(1), page(2), page(4)])).toEqual([
      pair(null, 0, null, 1),
      pair(1, null, 2, 3),
      pair(2, null, 4, null),
    ])
    expect(buildSpreads([])).toEqual([])
  })
})

describe('pageTurns', () => {
  it('marks the page read before each turn and the one read after', () => {
    // Spreads: 1 | 2–3 | 4–5 | 6–7 double | 8–9 | 10 (indexes 0 to 8)
    const turns = pageTurns(buildSpreads(basic.pages))
    expect([...turns.before]).toEqual([0, 2, 4, 5, 7])
    expect([...turns.after]).toEqual([1, 3, 5, 6, 8])
  })

  it('turns from a left page alone, and into a double page', () => {
    // 4 alone, then 5–6 on a spread of its own
    const turns = pageTurns(buildSpreads(conflicts.pages))
    expect(turns.before.has(3)).toBe(true)
    expect(turns.after.has(4)).toBe(true)
    expect(turns.before.has(4)).toBe(true)
  })

  it('has no turn for a single spread', () => {
    const page = { number: 1, number2: null, double: false } as Page
    expect(pageTurns(buildSpreads([page]))).toEqual({ before: new Set(), after: new Set() })
  })
})
