import { describe, expect, it } from 'vitest'
import { writeDocx } from '../../scripts/docx.ts'
import { fixtureScripts } from '../../scripts/fixtures.ts'
import { readDocx } from './docx.ts'
import { DEFAULT_LAYOUT_OPTIONS, proposeChapter } from './layout.ts'
import {
  autoPlace,
  checkLetters,
  fitText,
  freezePlaces,
  keepValidEdits,
  letterPage,
  LINE_HEIGHT,
  MIN_LETTER_SIZE,
  readingOrder,
  tokenize,
  wrap,
  type LetteredBalloon,
} from './lettering.ts'
import { helvetica } from './metrics.ts'
import { parseScript } from './parse.ts'
import type { Balloon, BalloonType, Page } from './script.ts'
import type { LayoutTree } from './tree.ts'

const chapters = await Promise.all(
  fixtureScripts().map(async (s) => parseScript(await readDocx(writeDocx(s)))),
)

const run = (text: string, bold = false) => ({ text, bold, italic: false, underline: false })

const balloon = (type: BalloonType, text: string, speaker = 'MARA'): Balloon => ({
  type,
  speaker: type === 'sfx' ? 'SFX' : speaker,
  modifiers: [],
  off: false,
  unlabeled: false,
  runs: [run(text)],
  text,
})

/** A one-panel page with these balloons, and its single-leaf layout. */
const onePanel = (balloons: Balloon[]) => {
  const page = {
    panels: [{ number: 1, description: '', shot: null, balloons }],
  } as unknown as Page
  const tree: LayoutTree = { kind: 'leaf', ids: [1] }
  return { page, tree }
}

const letterOne = (balloons: Balloon[], w: number, h: number) => {
  const { page, tree } = onePanel(balloons)
  return letterPage(page, tree, { x: 0, y: 0, w, h }, 4, {}, helvetica)[0]!
}

/** Deterministic random numbers, so a failure can be replayed. */
const random = (seed: number) => () => {
  seed = (seed * 1103515245 + 12345) % 2147483648
  return seed / 2147483648
}

describe('helvetica', () => {
  it('measures with the PDF font metrics', () => {
    // H e l l o: 722 + 556 + 222 + 222 + 556 thousandths
    expect(helvetica('Hello', false, 10)).toBeCloseTo(22.78, 10)
    expect(helvetica('Hello', true, 10)).toBeCloseTo(7.22 + 5.56 + 2.78 * 2 + 6.11, 10)
  })

  it('measures characters as the PDF prints them', () => {
    // A typographic apostrophe is quoteright (222); a no-break space is a space; a character
    // outside WinAnsi is printed, and measured, as a question mark.
    expect(helvetica('’', false, 1)).toBeCloseTo(0.222, 10)
    expect(helvetica('\u00a0', false, 1)).toBe(helvetica(' ', false, 1))
    expect(helvetica('ā', false, 1)).toBe(helvetica('?', false, 1))
  })
})

describe('tokenize and wrap', () => {
  it('keeps bold inside a word and drops spaces', () => {
    expect(tokenize([run('Ciao '), run('MON', true), run('DO!  e  poi')])).toEqual([
      [{ text: 'Ciao', bold: false }],
      [
        { text: 'MON', bold: true },
        { text: 'DO!', bold: false },
      ],
      [{ text: 'e', bold: false }],
      [{ text: 'poi', bold: false }],
    ])
  })

  it('breaks lines at the width, joining pieces of the same weight', () => {
    const tokens = tokenize([run('uno due '), run('tre quattro', true), run(' cinque sei sette')])
    const width = 20
    const lines = wrap(tokens, width, 3, helvetica)
    expect(lines.length).toBeGreaterThan(1)
    for (const line of lines) {
      const w = line.reduce((a, s) => a + helvetica(s.text, s.bold, 3), 0)
      expect(w).toBeLessThanOrEqual(width + 1e-9)
      // No two pieces in a row with the same weight
      line.forEach((s, i) => i && expect(s.bold).not.toBe(line[i - 1]!.bold))
    }
    expect(lines.map((l) => l.map((s) => s.text).join('')).join(' ')).toBe(
      'uno due tre quattro cinque sei sette',
    )
  })

  it('keeps a word longer than the width on a line of its own', () => {
    const lines = wrap(tokenize([run('a lunghissimissimamente b')]), 10, 3, helvetica)
    expect(lines.map((l) => l.map((s) => s.text).join(''))).toEqual([
      'a',
      'lunghissimissimamente',
      'b',
    ])
  })

  it('gives one empty line for an empty text', () => {
    expect(wrap([], 10, 3, helvetica)).toEqual([[]])
  })
})

describe('fitText', () => {
  const text = [run('Non ho mai visto una cosa così strana in tutta la mia vita, davvero.')]

  it('keeps the size when the text fits', () => {
    const fit = fitText(text, 60, 20, 3, helvetica)
    expect(fit.size).toBe(3)
    expect(fit.overflow).toBe(false)
  })

  it('shrinks the size until the lines fit', () => {
    const fit = fitText(text, 30, 10, 3, helvetica)
    expect(fit.size).toBeLessThan(3)
    expect(fit.lines.length * fit.size * LINE_HEIGHT).toBeLessThanOrEqual(10)
    expect(fit.overflow).toBe(false)
  })

  it('says when the text overflows at the smallest size', () => {
    const fit = fitText(text, 10, 5, 3, helvetica, 2)
    expect(fit.size).toBe(2)
    expect(fit.overflow).toBe(true)
  })
})

describe('autoPlace', () => {
  it('alternates speakers left and right, in script order top to bottom', () => {
    const items = [
      balloon('dialogue', 'Dove sei stata tutta la notte?', 'MARA'),
      balloon('dialogue', 'Al porto.', 'TEO'),
      balloon('dialogue', 'Con chi?', 'MARA'),
    ].map((b, i) => ({ key: `1.${i}`, balloon: b }))
    const place = autoPlace(items, 120, 100, helvetica)
    const [a, b, c] = ['1.0', '1.1', '1.2'].map((k) => place[k]!)
    expect(a!.x).toBeLessThan(0.5)
    expect(b!.x + b!.w).toBeGreaterThan(0.5)
    expect(b!.x).toBeGreaterThan(a!.x)
    expect(c!.x).toBeCloseTo(a!.x, 10)
    expect(b!.y).toBeGreaterThan(a!.y)
    expect(c!.y).toBeGreaterThan(b!.y)
    // Dialogue has a tail below the balloon
    expect(a!.tailY!).toBeGreaterThan(a!.y + a!.h)
  })

  it('puts captions on the left, sound effects in the middle, without tails', () => {
    const items = [balloon('caption', 'Il giorno dopo.'), balloon('sfx', 'crash')].map((b, i) => ({
      key: `1.${i}`,
      balloon: b,
    }))
    const place = autoPlace(items, 100, 80, helvetica)
    const caption = place['1.0']!
    const sfx = place['1.1']!
    expect(caption.x).toBeLessThan(0.1)
    expect(sfx.x + sfx.w / 2).toBeCloseTo(0.5, 10)
    expect(caption.tailX).toBeNull()
    expect(sfx.tailX).toBeNull()
  })
})

describe('letterPage', () => {
  it('places every balloon of the generated scripts inside its panel, with no checks failed', () => {
    let balloons = 0
    let layouts = 0
    for (const chapter of chapters) {
      const proposals = proposeChapter(chapter, DEFAULT_LAYOUT_OPTIONS, 'test')
      chapter.pages.forEach((page, i) => {
        // Every proposal, not only the first: the user can move along them
        for (const [k, proposal] of proposals[i]!.proposals.entries()) {
          layouts++
          const panels = letterPage(page, proposal.tree, proposals[i]!.inner, 4, {}, helvetica)
          for (const panel of panels) {
            if (k === 0) balloons += panel.balloons.length
            expect(checkLetters(panel.balloons, panel.rect.w, panel.rect.h)).toEqual([])
          }
        }
      })
    }
    expect(balloons).toBe(33)
    expect(layouts).toBe(395)
  })

  it('never makes a balloon its text overflows, nor two that overlap, on 4,000 random panels', () => {
    const next = random(7)
    const words = ['la', 'notte', 'è', 'lunga', 'e', 'piena', 'di', 'TERRORI', 'mai', 'così']
    const types: BalloonType[] = ['dialogue', 'dialogue', 'thought', 'caption', 'narration', 'sfx']
    const seen: Record<string, number> = {}
    for (let t = 0; t < 4000; t++) {
      const w = 30 + next() * 160
      const h = 30 + next() * 240
      const balloons = Array.from({ length: 1 + Math.floor(next() * 6) }, () => {
        const type = types[Math.floor(next() * types.length)]!
        const length = type === 'sfx' ? 1 : 1 + Math.floor(next() * 30)
        const text = Array.from({ length }, () => words[Math.floor(next() * words.length)]).join(
          ' ',
        )
        return balloon(type, text, ['MARA', 'TEO', ''][Math.floor(next() * 3)])
      })
      const panel = letterOne(balloons, w, h)
      const issues = checkLetters(panel.balloons, w, h)
      for (const issue of issues) seen[issue.kind] = (seen[issue.kind] ?? 0) + 1
      expect(issues.filter((i) => i.kind === 'overflow' || i.kind === 'overlap')).toEqual([])
      // Nothing smaller than the smallest size
      for (const b of panel.balloons) expect(b.size).toBeGreaterThanOrEqual(MIN_LETTER_SIZE - 1e-9)
    }
    // Panels with too much text exist in the sample, and they are reported
    expect(seen.outside).toBeGreaterThan(100)
    expect(seen.crowded).toBeGreaterThan(100)
  })

  it('puts merged panels’ balloons together and leaves added panels empty', () => {
    const page = chapters[0]!.pages.find(
      (p) => p.panels.filter((x) => x.balloons.length).length >= 2,
    )!
    const withBalloons = page.panels.flatMap((p, i) => (p.balloons.length ? [i + 1] : []))
    const [a, b] = withBalloons as [number, number]
    const rest = page.panels.map((_, i) => i + 1).filter((id) => id !== a && id !== b)
    const tree: LayoutTree = {
      kind: 'split',
      dir: 'rows',
      children: [
        { kind: 'leaf', ids: [a, b] },
        { kind: 'leaf', ids: rest },
        { kind: 'leaf', ids: [] },
      ],
      ratios: [0.5, 0.3, 0.2],
    }
    const panels = letterPage(page, tree, { x: 10, y: 10, w: 190, h: 277 }, 4, {}, helvetica)
    expect(panels[0]!.balloons.map((x) => x.key)).toEqual([
      ...page.panels[a - 1]!.balloons.map((_, j) => `${a}.${j}`),
      ...page.panels[b - 1]!.balloons.map((_, j) => `${b}.${j}`),
    ])
    expect(panels[2]!.balloons).toEqual([])
  })

  it('applies the user’s edits over the automatic place', () => {
    const { page, tree } = onePanel([
      balloon('dialogue', 'Dove sei stata?'),
      balloon('dialogue', 'Al porto.', 'TEO'),
    ])
    const inner = { x: 0, y: 0, w: 100, h: 80 }
    const [auto] = letterPage(page, tree, inner, 4, {}, helvetica)
    const [edited] = letterPage(
      page,
      tree,
      inner,
      4,
      { '1.1': { x: 0.1, y: 0.6, type: 'caption' } },
      helvetica,
    )
    expect(edited!.balloons[0]).toEqual(auto!.balloons[0])
    const b = edited!.balloons[1]!
    expect(b.type).toBe('caption')
    expect(b.ellipse).toBe(false)
    expect(b.tail).toBeNull()
    expect(b.box.x).toBeCloseTo(10, 10)
    expect(b.box.y).toBeCloseTo(48, 10)
    expect(b.box.w).toBeCloseTo(auto!.balloons[1]!.box.w, 10)
  })

  it('sets sound effects as one bold line in capitals', () => {
    const [b] = letterOne([balloon('sfx', 'Crash')], 100, 80).balloons
    expect(b!.lines).toEqual([[{ text: 'CRASH', bold: true }]])
    expect(b!.ellipse).toBe(false)
  })
})

describe('edits after a reload', () => {
  it('keeps only the edits that still point at a balloon', () => {
    const { page } = onePanel([balloon('dialogue', 'Uno'), balloon('dialogue', 'Due')])
    const edits = { '1.0': { x: 0.1 }, '1.2': { x: 0.2 }, '2.0': { x: 0.3 }, odd: { x: 0.4 } }
    expect(keepValidEdits(edits, page)).toEqual({ '1.0': { x: 0.1 } })
  })

  it('freezes automatic places, keeping the user’s', () => {
    const panel = letterOne([balloon('dialogue', 'Uno'), balloon('caption', 'Due')], 100, 80)
    const frozen = freezePlaces({ '1.0': { x: 0.5 } }, panel)
    expect(frozen['1.0']).toEqual({ x: 0.5 })
    expect(frozen['1.1']).toEqual(panel.balloons[1]!.place)
  })
})

describe('checkLetters', () => {
  const at = (key: string, x: number, y: number, w: number, h: number, extra = {}) =>
    ({ key, box: { x, y, w, h }, ellipse: false, overflow: false, ...extra }) as LetteredBalloon

  it('finds nothing in well placed balloons', () => {
    expect(checkLetters([at('1.0', 5, 5, 30, 10), at('1.1', 50, 20, 30, 10)], 100, 100)).toEqual([])
  })

  it('reports overflow, balloons outside the panel and crowded panels', () => {
    const issues = checkLetters(
      [at('1.0', 0, 0, 90, 60, { overflow: true }), at('1.1', 10, 70, 30, 40)],
      100,
      100,
    )
    expect(issues).toEqual([
      { kind: 'overflow', key: '1.0' },
      { kind: 'outside', key: '1.1' },
      { kind: 'crowded', percent: 66 },
    ])
  })

  it('reports overlaps and balloons out of reading order', () => {
    const issues = checkLetters([at('1.0', 50, 40, 30, 10), at('1.1', 40, 5, 30, 40)], 100, 100)
    expect(issues).toContainEqual({ kind: 'overlap', keys: ['1.0', '1.1'] })
    expect(issues).toContainEqual({ kind: 'order', keys: ['1.0', '1.1'] })
  })

  it('reads a row left to right, then top to bottom', () => {
    const left = { x: 0, y: 0, w: 10, h: 10 }
    expect(readingOrder(left, { x: 20, y: 2, w: 10, h: 10 })).toBeLessThan(0)
    expect(readingOrder({ x: 20, y: 0, w: 10, h: 10 }, { x: 0, y: 30, w: 10, h: 10 })).toBeLessThan(
      0,
    )
  })
})
