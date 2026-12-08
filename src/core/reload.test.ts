import { describe, expect, it } from 'vitest'
import { writeDocx, type Paragraph, type Run } from '../../scripts/docx.ts'
import { fixtureScripts } from '../../scripts/fixtures.ts'
import { readDocx } from './docx.ts'
import { scriptDiff, splitLeaf } from './edit.ts'
import { proposeChapter } from './layout.ts'
import { parseScript } from './parse.ts'
import {
  adaptTree,
  chapterFingerprint,
  diffChapters,
  markReviewed,
  NEW_WORK,
  reloadWork,
  type PageWork,
} from './reload.ts'
import type { Chapter } from './script.ts'
import { isValidTree, treeIds, type LayoutTree } from './tree.ts'

const leaf = (...ids: number[]): LayoutTree => ({ kind: 'leaf', ids })
const rows = (ratios: number[], ...children: LayoutTree[]): LayoutTree => ({
  kind: 'split',
  dir: 'rows',
  ratios,
  children,
})
const cols = (ratios: number[], ...children: LayoutTree[]): LayoutTree => ({
  kind: 'split',
  dir: 'cols',
  ratios,
  children,
})

describe('adaptTree', () => {
  const page = rows([2 / 3, 1 / 3], leaf(1), cols([0.5, 0.5], leaf(2), leaf(3)))

  it('takes out the panels beyond the new count, with their frames', () => {
    expect(adaptTree(page, 3, 2)).toEqual(rows([2 / 3, 1 / 3], leaf(1), leaf(2)))
    expect(adaptTree(rows([0.5, 0.5], leaf(1), leaf(2, 3)), 3, 2)).toEqual(
      rows([0.5, 0.5], leaf(1), leaf(2)),
    )
  })

  it('keeps the panels the user added', () => {
    const withAdded = rows([0.5, 0.5], leaf(1), cols([0.5, 0.5], leaf(2), leaf()))
    expect(adaptTree(withAdded, 2, 1)).toEqual(rows([0.5, 0.5], leaf(1), leaf()))
  })

  it('adds new panels each below the one before', () => {
    const t = adaptTree(page, 3, 4)!
    expect(t).toEqual(
      rows([2 / 3, 1 / 3], leaf(1), cols([0.5, 0.5], leaf(2), rows([0.5, 0.5], leaf(3), leaf(4)))),
    )
    expect(adaptTree(leaf(1), 1, 3)).toEqual(rows([0.5, 0.25, 0.25], leaf(1), leaf(2), leaf(3)))
  })

  it('gives null when nothing is left, and the same layout for the same count', () => {
    expect(adaptTree(page, 3, 0)).toBeNull()
    expect(adaptTree(page, 3, 3)).toEqual(page)
  })
})

// ---- Scripts edited by hand ----

const [original] = fixtureScripts()

/** The basic script with its paragraphs changed by `edit`, read as Breakdown reads it. */
async function edited(edit: (ps: Paragraph[]) => void): Promise<Chapter> {
  const paragraphs = structuredClone(original.paragraphs)
  edit(paragraphs)
  return parseScript(await readDocx(writeDocx({ title: original.title, paragraphs })))
}

const text = (p: Paragraph) => p.runs.map((r) => r.text).join('')
const plain = (t: string): Run[] => [{ text: t, flags: '' }]
const heading = (ps: Paragraph[], n: number) =>
  ps.findIndex((p) => p.style === 'Heading1' && new RegExp(`^PAGINA ${n}\\b`).test(text(p)))

const before = await edited(() => {})

/** The user's work: page 1 edited by hand (an added panel), the other pages on a proposal. */
function userWork(chapter: Chapter): Map<number, PageWork> {
  const results = proposeChapter(chapter)
  const work = new Map<number, PageWork>()
  chapter.pages.forEach((page, i) => {
    const tree = results[i].proposals[0]?.tree ?? null
    work.set(page.number, {
      ...NEW_WORK,
      layout: tree && page.number === 1 ? splitLeaf(tree, [0], 'rows', results[i].inner, 4) : null,
      proposal: page.number === 3 ? 2 : 0,
    })
  })
  // Page 9 has a layout of the user's too
  work.set(9, { ...work.get(9)!, layout: results[7].proposals[0].tree })
  return work
}

describe('diffChapters and chapterFingerprint', () => {
  it('sees no change when only the way the count is written changes', async () => {
    const digits = await edited((ps) => {
      ps[heading(ps, 1)].runs = plain('PAGINA 1 (3 pannelli)')
    })
    expect(diffChapters(before, digits)).toMatchObject({
      text: [],
      panels: [],
      added: [],
      removed: [],
    })
    expect(chapterFingerprint(digits)).toBe(chapterFingerprint(before))
  })

  it('tells text changes, panel changes, added and removed pages apart', async () => {
    const after = await edited((ps) => {
      // Page 2: a balloon says something else
      const sfx = ps.findIndex((p, i) => i > heading(ps, 2) && p.style === 'ComicsDialogue')
      ps[sfx].runs = plain('SFX:\tTUMP TUMP')
      // Page 1: a fourth panel
      ps.splice(heading(ps, 2), 0, {
        style: 'ComicsPanel',
        runs: [{ text: 'Pannello 4: ', flags: 'b' }, ...plain('CAMPO MEDIO. Teo alla porta.')],
      })
      // Page 9 removed, page 11 added before the end
      ps.splice(heading(ps, 9), heading(ps, 10) - heading(ps, 9))
      ps.splice(
        ps.length - 1,
        0,
        { style: 'Heading1', runs: plain('PAGINA 11') },
        {
          style: 'ComicsPanel',
          runs: [{ text: 'Pannello 1: ', flags: 'b' }, ...plain('TOTALE. Il faro acceso.')],
        },
      )
    })
    expect(diffChapters(before, after)).toEqual({
      same: [3, 4, 5, 6, 8, 10],
      text: [2],
      panels: [1],
      added: [11],
      removed: [9],
    })
    expect(chapterFingerprint(after)).not.toBe(chapterFingerprint(before))
  })
})

describe('reloadWork', () => {
  it('keeps, adapts, marks and reports, as the design says', async () => {
    const after = await edited((ps) => {
      ps[ps.findIndex((p, i) => i > heading(ps, 3) && p.style === 'ComicsDialogue')].runs = plain(
        'TEO:\tRotto? Chi verrebbe fin qui?',
      )
      ps.splice(heading(ps, 2), 0, {
        style: 'ComicsPanel',
        runs: [{ text: 'Pannello 4: ', flags: 'b' }, ...plain('CAMPO MEDIO. Teo alla porta.')],
      })
      ps[heading(ps, 10)].runs = plain('PAGINA 10 & 11 (due pannelli)')
      ps.splice(heading(ps, 9), heading(ps, 10) - heading(ps, 9))
    })
    const old = userWork(before)
    const { work, diff, setAside } = reloadWork(before, old, after)

    // Page 1: four panels now; the user's layout is adapted and the page is to review
    const one = work.get(1)!
    expect(one.review).toEqual({ kind: 'panel-count', from: 3, to: 4, adapted: true })
    expect(isValidTree(one.layout!, 4)).toBe(true)
    expect(treeIds(one.layout!)).toEqual([1, 2, 3, 4])
    // The panel the user added is still there
    expect(scriptDiff(one.layout!).added).toBe(1)
    // Page 3: the text changed, the chosen proposal stays
    expect(work.get(3)).toEqual({ ...NEW_WORK, proposal: 2, textChanged: true })
    // Page 2: unchanged
    expect(work.get(2)).toEqual(NEW_WORK)
    // Page 10 is now double
    expect(work.get(10)!.review).toEqual({ kind: 'double', double: true })
    // Page 9 is gone with the user's layout: reported
    expect(diff.removed).toEqual([9])
    expect(setAside).toEqual([9])
    expect(work.has(9)).toBe(false)
  })

  it('keeps the marks across reloads until the page is marked as reviewed', async () => {
    const after = await edited((ps) => {
      ps[ps.findIndex((p, i) => i > heading(ps, 3) && p.style === 'ComicsDialogue')].runs =
        plain('TEO:\tRotto?')
    })
    const first = reloadWork(before, userWork(before), after)
    const again = reloadWork(after, first.work, after)
    expect(again.work.get(3)!.textChanged).toBe(true)
    expect(markReviewed(again.work.get(3)!)).toEqual({ ...NEW_WORK, proposal: 2 })
  })

  it('gives new pages a proposal and a mark, and a page without a layout a new proposal', async () => {
    const after = await edited((ps) => {
      ps.splice(
        ps.length - 1,
        0,
        { style: 'Heading1', runs: plain('PAGINA 11') },
        {
          style: 'ComicsPanel',
          runs: [{ text: 'Pannello 1: ', flags: 'b' }, ...plain('TOTALE. Il faro acceso.')],
        },
      )
      // Page 2 loses its last panel and the balloons after it
      ps.splice(
        ps.findIndex((p, i) => i > heading(ps, 2) && text(p).startsWith('Pannello 4')),
        3,
      )
    })
    const { work } = reloadWork(before, userWork(before), after)
    expect(work.get(11)).toEqual({ ...NEW_WORK, review: { kind: 'new-page' } })
    expect(work.get(2)).toEqual({
      ...NEW_WORK,
      review: { kind: 'panel-count', from: 4, to: 3, adapted: false },
    })
  })
})
