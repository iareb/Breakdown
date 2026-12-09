import { describe, expect, it } from 'vitest'
import { writeDocx } from '../../scripts/docx.ts'
import { fixtureScripts } from '../../scripts/fixtures.ts'
import { readDocx } from './docx.ts'
import type { Hint } from './hints.ts'
import {
  DEFAULT_LAYOUT_OPTIONS,
  hintSatisfaction,
  proposeChapter,
  proposeLayouts,
  type LayoutOptions,
} from './layout.ts'
import { parseScript } from './parse.ts'
import type { Page, Panel, Shot } from './script.ts'
import { isValidTree, leafBoxes } from './tree.ts'

const chapters = await Promise.all(
  fixtureScripts().map(async (s) => parseScript(await readDocx(writeDocx(s)))),
)

const panel = (shot: Shot | null = null): Panel => ({
  number: 1,
  description: '',
  shot,
  balloons: [],
})

const page = (panels: Panel[], extra: Partial<Page> = {}): Page => ({
  number: 1,
  number2: null,
  heading: '',
  declaredPanels: null,
  notes: [],
  panels: panels.map((p, i) => ({ ...p, number: i + 1 })),
  orphanBalloons: [],
  double: false,
  splash: false,
  hints: [],
  unrecognizedNotes: [],
  ...extra,
})

const hint = (kind: Hint['kind'], panels: number[], value: number | null = null): Hint => ({
  kind,
  panels,
  value,
  sentence: '',
  panel: null,
})

describe('proposeLayouts on the generated scripts', () => {
  it('never gives two proposals that look the same', () => {
    for (const chapter of chapters) {
      for (const { proposals, inner } of proposeChapter(chapter)) {
        const looks = proposals.map((p) =>
          leafBoxes(p.tree, inner, DEFAULT_LAYOUT_OPTIONS.gutter)
            .map(({ rect: r }) => [r.x, r.y, r.w, r.h].map((v) => v.toFixed(2)).join(' '))
            .join(', '),
        )
        expect(new Set(looks).size).toBe(looks.length)
      }
    }
    // Two panels: one above the other, or side by side
    expect(proposeLayouts(page([panel(), panel()])).proposals).toHaveLength(2)
  })

  it('gives at most 24 valid proposals per page, best first, inside the margins', () => {
    for (const chapter of chapters) {
      proposeChapter(chapter).forEach((result, i) => {
        const count = chapter.pages[i].panels.length
        expect(result.proposals.length).toBeLessThanOrEqual(24)
        expect(result.proposals.length > 0).toBe(count > 0)
        const scores = result.proposals.map((p) => p.score)
        expect(scores).toEqual([...scores].sort((a, b) => a - b))
        for (const p of result.proposals) {
          expect(isValidTree(p.tree, count)).toBe(true)
          for (const { rect } of leafBoxes(p.tree, result.inner, DEFAULT_LAYOUT_OPTIONS.gutter)) {
            expect(rect.x).toBeGreaterThanOrEqual(result.inner.x - 1e-9)
            expect(rect.y).toBeGreaterThanOrEqual(result.inner.y - 1e-9)
            expect(rect.x + rect.w).toBeLessThanOrEqual(result.inner.x + result.inner.w + 1e-9)
            expect(rect.y + rect.h).toBeLessThanOrEqual(result.inner.y + result.inner.h + 1e-9)
          }
        }
      })
    }
  })

  it('is deterministic', () => {
    for (const chapter of chapters) {
      expect(proposeChapter(chapter, DEFAULT_LAYOUT_OPTIONS, 'seed')).toEqual(
        proposeChapter(chapter, DEFAULT_LAYOUT_OPTIONS, 'seed'),
      )
    }
  })

  it('follows every hint about size, place and order in the first proposal', () => {
    for (const chapter of chapters) {
      for (const result of proposeChapter(chapter)) {
        let orientationMissed = 0
        for (const { hint: h, satisfied } of result.proposals[0]?.hints ?? []) {
          if (h.kind === 'horizontal' || h.kind === 'vertical') {
            if (satisfied < 1) orientationMissed++
          } else {
            expect(satisfied, h.sentence).toBe(1)
          }
        }
        // Orientation can clash with the rest of a page ("panel 1 horizontal and 2/3 of the
        // page; panels 2 and 3 vertical, one under the other"): one may give way
        expect(orientationMissed).toBeLessThanOrEqual(1)
      }
    }
  })

  it('makes double pages two sheets wide', () => {
    const basic = chapters[0]
    const results = proposeChapter(basic)
    const double = basic.pages.findIndex((p) => p.double)
    expect(results[double].size).toEqual({ w: 420, h: 297 })
    expect(results[0].size).toEqual({ w: 210, h: 297 })
  })
})

describe('proposeLayouts', () => {
  it('gives nothing for a page without panels, and the whole page for one panel', () => {
    expect(proposeLayouts(page([])).proposals).toEqual([])
    const one = proposeLayouts(page([panel()]))
    expect(one.proposals).toHaveLength(1)
    expect(one.proposals[0].tree).toEqual({ kind: 'leaf', ids: [1] })
    expect(one.inner).toEqual({ x: 10, y: 10, w: 190, h: 277 })
  })

  it('says which shots changed a panel, unless a hint or the options say otherwise', () => {
    const p = page([panel('CAMPO LUNGHISSIMO'), panel('PRIMO PIANO'), panel('CAMPO MEDIO')])
    expect(proposeLayouts(p).shots).toEqual([
      { panel: 1, shot: 'CAMPO LUNGHISSIMO', weight: 2 },
      { panel: 2, shot: 'PRIMO PIANO', weight: -1 },
    ])
    const withHint = { ...p, hints: [hint('small', [1])] }
    expect(proposeLayouts(withHint).shots).toEqual([{ panel: 2, shot: 'PRIMO PIANO', weight: -1 }])
    const off: LayoutOptions = { ...DEFAULT_LAYOUT_OPTIONS, useShots: false }
    expect(proposeLayouts(p, off).shots).toEqual([])
  })

  it('makes a long shot larger than a close-up', () => {
    const p = page([panel('CAMPO LUNGHISSIMO'), panel('PARTICOLARE')])
    const result = proposeLayouts(p)
    const [a, b] = leafBoxes(result.proposals[0].tree, result.inner, 4).map((x) => x.rect)
    expect(a.w * a.h).toBeGreaterThan(b.w * b.h)
  })

  it('leaves out hints about several panels that name only one', () => {
    const p = page([panel(), panel(), panel()], {
      hints: [hint('stacked', [2]), hint('largest', [3])],
    })
    expect(proposeLayouts(p).proposals[0].hints.map((h) => h.hint.kind)).toEqual(['largest'])
  })

  it('discourages the structure of the page before', () => {
    // Five panels: the first proposal's arrangement has one structure only
    const p = page([panel(), panel(), panel(), panel(), panel()])
    const first = proposeLayouts(p, DEFAULT_LAYOUT_OPTIONS, { seed: 's', previousSignature: null })
    const signature = first.proposals[0].signature
    const next = proposeLayouts(p, DEFAULT_LAYOUT_OPTIONS, {
      seed: 's',
      previousSignature: signature,
    })
    const again = next.proposals.find((x) => x.signature === signature)!
    expect(again.score).toBeCloseTo(first.proposals[0].score + 1.2)
  })
})

describe('hintSatisfaction', () => {
  const r = (x: number, y: number, w: number, h: number) => ({ x, y, w, h })
  // Panel 1 on top, 2 and 3 side by side below; gutter 4
  const rects = [null, r(0, 0, 100, 60), r(0, 64, 48, 36), r(52, 64, 48, 36)]
  const area = 100 * 100

  it.each<[Hint, number]>([
    [hint('largest', [1]), 1],
    [hint('largest', [2]), 0],
    [hint('small', [2]), 1],
    [hint('small', [1]), 0],
    [hint('fraction', [1], 0.6), 1],
    [hint('fraction', [1], 1 / 3), 0],
    [hint('horizontal', [1, 2]), 1],
    [hint('vertical', [1, 2]), 0],
    [hint('row', [2, 3]), 1],
    [hint('stacked', [1, 2]), 1],
    [hint('stacked', [2, 3]), 0],
    [hint('growing', [2, 3, 1]), 1],
    [hint('growing', [1, 2, 3]), 0.5],
  ])('%o → %d', (h, expected) => {
    expect(hintSatisfaction(h, rects, 4, area)).toBe(expected)
  })
})
