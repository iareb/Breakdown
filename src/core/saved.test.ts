import { describe, expect, it } from 'vitest'
import { writeDocx } from '../../scripts/docx.ts'
import { fixtureScripts } from '../../scripts/fixtures.ts'
import { moveBorder, splitLeaf } from './edit.ts'
import { arrangement, DEFAULT_LAYOUT_OPTIONS, proposeChapter } from './layout.ts'
import { openScript, type OpenScript } from './load.ts'
import { chapterFingerprint, NEW_WORK, type PageWork } from './reload.ts'
import type { Page } from './script.ts'
import { borders } from './tree.ts'
import {
  dated,
  matchSaved,
  readSaved,
  restoreWork,
  undated,
  writeSaved,
  type SavedStoryboard,
  type SetAside,
} from './saved.ts'

type Located = OpenScript & { path: string }
const PATH = 'C:\\Scripts\\basic.docx'
const NOW = new Date('2026-12-09T20:00:00Z')

const scripts = (await Promise.all(
  fixtureScripts().map((s) => openScript(writeDocx(s), s.expected.file, PATH)),
)) as Located[]
const basic = scripts[0]!

/** Every other page edited, the others on their third proposal where there is one. */
const someWork = (script: OpenScript): PageWork[] =>
  script.proposals.map(({ proposals, inner }, i) => {
    const tree = proposals[0]?.tree
    if (!tree) return NEW_WORK
    if (i % 2) return { ...NEW_WORK, proposal: Math.min(2, proposals.length - 1) }
    const edge = borders(tree, inner, 4)[0]
    const layout = edge
      ? moveBorder(tree, edge.path, edge.i, 7.3, inner, 4, false)
      : splitLeaf(tree, [], 'rows', inner, 4)
    return { ...NEW_WORK, layout }
  })

const identity = (script: OpenScript, address: string) => ({
  address,
  name: script.name,
  fingerprint: chapterFingerprint(script.chapter),
})

const save = (script: Located, work: PageWork[], setAside: SetAside[] = []) =>
  dated(writeSaved(script, identity(script, PATH), work, setAside), NOW)

const parsed = (text: string): SavedStoryboard => {
  const read = readSaved(text)
  if (read.kind !== 'ok') throw new Error(read.kind)
  return read.storyboard
}

/** The script with other pages, proposed again. */
const withPages = (script: Located, pages: Page[]): Located => {
  const chapter = { ...script.chapter, pages }
  return { ...script, chapter, proposals: proposeChapter(chapter, script.options, script.seed) }
}
/** Without its hints too, as they may name the panel that goes. */
const withoutLastPanel = (page: Page): Page => ({
  ...page,
  panels: page.panels.slice(0, -1),
  hints: [],
})

describe('saving and restoring', () => {
  it('gives back every layout and chosen proposal', () => {
    for (const script of scripts) {
      const work = someWork(script)
      const restored = restoreWork(script, parsed(save(script, work)))
      expect(restored.pages.map((p) => p.work)).toEqual(work)
      expect(restored).toMatchObject({ setAside: [], put: [], back: [] })
      expect(restored.pages.every((p) => !p.undo.length && !p.redo.length)).toBe(true)
    }
  })

  it('finds a chosen proposal by what it looks like, not by its place in the list', () => {
    const work = someWork(basic)
    const options = { ...DEFAULT_LAYOUT_OPTIONS, margin: 20, gutter: 9 }
    const other = { ...basic, options, proposals: proposeChapter(basic.chapter, options, 'b.docx') }
    const { pages } = restoreWork(other, parsed(save(basic, work)))
    let moved = 0
    work.forEach((w, i) => {
      if (!w.proposal) return
      const before = arrangement(basic.proposals[i]!.proposals[w.proposal]!.tree)
      const all = other.proposals[i]!.proposals.map((p) => arrangement(p.tree))
      expect(pages[i]!.work.proposal).toBe(Math.max(0, all.indexOf(before)))
      if (pages[i]!.work.proposal !== w.proposal) moved++
    })
    expect(moved).toBeGreaterThan(0)
  })

  it('gives the same text again when nothing changed', () => {
    for (const script of scripts) {
      const storyboard = parsed(save(script, someWork(script)))
      const work = restoreWork(script, storyboard).pages.map((p) => p.work)
      expect(writeSaved(script, identity(script, PATH), work, [])).toBe(undated(storyboard))
    }
  })

  it('holds no text of the script beyond its title', () => {
    const text = save(basic, someWork(basic))
    for (const page of basic.chapter.pages)
      for (const panel of page.panels)
        for (const words of [panel.description, ...panel.balloons.map((b) => b.text)])
          if (words.length > 12) expect(text).not.toContain(words)
  })
})

describe('a script that changed', () => {
  const work = someWork(basic)
  // Pages 1, 3 and 5 are edited; page 3 loses a panel
  const changed = withPages(
    basic,
    basic.chapter.pages.map((p, i) => (i === 2 ? withoutLastPanel(p) : p)),
  )

  it('sets aside the layouts that no longer fit, and keeps the others', () => {
    const r = restoreWork(changed, parsed(save(basic, work)))
    expect(r.put).toEqual([3])
    expect(r.pages[2]!.work).toEqual(NEW_WORK)
    expect(r.setAside).toEqual([
      { number: 3, panels: 5, margin: null, gutter: null, layout: work[2]!.layout },
    ])
    expect(r.pages.filter((_, i) => i !== 2).map((p) => p.work)).toEqual(
      work.filter((_, i) => i !== 2),
    )
  })

  it('gives a layout back when its panels are back, even after other saves', () => {
    const r = restoreWork(changed, parsed(save(basic, work)))
    const again = save(
      changed,
      r.pages.map((p) => p.work),
      r.setAside,
    )
    expect(restoreWork(changed, parsed(again))).toMatchObject({ put: [], back: [] })
    const back = restoreWork(basic, parsed(again))
    expect(back.back).toEqual([3])
    expect(back.setAside).toEqual([])
    expect(back.pages.map((p) => p.work)).toEqual(work)
  })

  it('does not bring back a layout the user went without', () => {
    const aside = [{ number: 3, panels: 5, margin: null, gutter: null, layout: work[2]!.layout! }]
    const plain = basic.chapter.pages.map(() => NEW_WORK)
    const r = restoreWork(basic, parsed(save(basic, plain, aside)))
    expect(r.pages[2]!.work.layout).toBeNull()
    expect(r.setAside).toEqual(aside)
  })

  it('keeps the layout of a page that is gone', () => {
    const shorter = withPages(basic, basic.chapter.pages.slice(1))
    const r = restoreWork(shorter, parsed(save(basic, work)))
    expect(r.put).toEqual([1])
    expect(r.setAside[0]!.layout).toEqual(work[0]!.layout)
    expect(r.pages.map((p) => p.work)).toEqual(work.slice(1))
  })

  it('tells two pages with the same number apart by their order', () => {
    const twice = withPages(
      basic,
      basic.chapter.pages.map((p, i) => (i === 2 ? { ...p, number: 1 } : p)),
    )
    const r = restoreWork(twice, parsed(save(twice, work)))
    expect(r.pages.map((p) => p.work)).toEqual(work)
  })
})

describe('a page’s own margin and gutter', () => {
  const framed = (work: PageWork[]) =>
    work.map((w, i) => (i === 0 || i === 2 ? { ...w, margin: 14, gutter: 2.5 } : w))
  const work = framed(someWork(basic))

  it('come back with the page, with or without a layout', () => {
    const plain = framed(basic.chapter.pages.map(() => NEW_WORK))
    for (const w of [work, plain])
      expect(restoreWork(basic, parsed(save(basic, w))).pages.map((p) => p.work)).toEqual(w)
  })

  it('stay when the panels change, and follow the layout of a page that goes and comes back', () => {
    const pages = basic.chapter.pages
    const fewer = withPages(
      basic,
      pages.map((p, i) => (i === 2 ? withoutLastPanel(p) : p)),
    )
    expect(restoreWork(fewer, parsed(save(basic, work))).pages[2]!.work).toEqual({
      ...NEW_WORK,
      margin: 14,
      gutter: 2.5,
    })
    const gone = withPages(basic, pages.slice(1))
    const r = restoreWork(gone, parsed(save(basic, work)))
    const again = save(
      gone,
      r.pages.map((p) => p.work),
      r.setAside,
    )
    expect(restoreWork(basic, parsed(again)).pages.map((p) => p.work)).toEqual(work)
  })

  it('are missing in a file of format 1, which is read all the same', () => {
    const old = JSON.parse(save(basic, someWork(basic)))
    old.format = 1
    for (const p of old.pages) {
      delete p.margin
      delete p.gutter
    }
    const r = restoreWork(basic, parsed(JSON.stringify(old)))
    expect(r.pages.map((p) => p.work)).toEqual(someWork(basic))
  })
})

describe('readSaved', () => {
  const good = JSON.parse(save(basic, someWork(basic))) as Record<string, unknown>
  const kind = (change: object) => readSaved(JSON.stringify({ ...good, ...change })).kind

  it('refuses a file from a newer version, and says whose it is', () => {
    expect(readSaved('{"format":3,"address":"C:\\\\a.docx","pages":"?"}')).toEqual({
      kind: 'newer',
      address: 'C:\\a.docx',
    })
    expect(readSaved('{"format":7}')).toEqual({ kind: 'newer', address: null })
  })

  it('calls damaged whatever is not a whole storyboard', () => {
    const text = JSON.stringify(good)
    for (const t of [null, '', 'x', 'null', '[]', '{}', '{"format":0}', text.slice(0, -20)])
      expect(readSaved(t).kind).toBe('damaged')
    expect(kind({})).toBe('ok')
    expect(kind({ address: 3 })).toBe('damaged')
    expect(kind({ pages: null })).toBe('damaged')
    expect(kind({ pages: [null] })).toBe('damaged')
    const page = (layout: unknown) =>
      kind({ pages: [{ number: 1, panels: 2, proposal: null, layout }] })
    const leaf = (...ids: unknown[]) => ({ kind: 'leaf', ids })
    const split = (children: unknown, ratios: unknown) => ({
      kind: 'split',
      dir: 'rows',
      children,
      ratios,
    })
    expect(page(split([leaf(1), leaf(2)], [0.5, 0.5]))).toBe('ok')
    expect(page(null)).toBe('ok')
    const framed = (margin: unknown) =>
      kind({ pages: [{ number: 1, panels: 2, proposal: null, layout: null, margin }] })
    expect(framed(12)).toBe('ok')
    expect(framed('12')).toBe('damaged')
    for (const bad of [
      3,
      {},
      leaf(1),
      leaf(1, 'x'),
      split(null, [1]),
      split([leaf(1), null], [0.5, 0.5]),
      split([leaf(1), leaf(2)], [0.5]),
      split([leaf(1), leaf(2)], [0.5, 'x']),
      split([leaf(1), leaf(2)], [0.9, 0.9]),
      split([leaf(1), leaf(1)], [0.5, 0.5]),
    ])
      expect(page(bad)).toBe('damaged')
  })
})

describe('matchSaved', () => {
  const fingerprint = chapterFingerprint(basic.chapter)
  const at = (id: string, path: string, saved = NOW) => ({
    id,
    text: dated(writeSaved(basic, identity(basic, path), [], []), saved),
  })

  it('looks for the address first, whatever its case and slashes on Windows', () => {
    const files = [at('a', 'D:\\other.docx'), at('b', PATH)]
    for (const path of [PATH, 'c:/scripts/BASIC.docx']) {
      const m = matchSaved(files, path, 'changed since')
      expect(m.here?.id).toBe('b')
      expect(m.elsewhere).toBeNull()
    }
    // Elsewhere names differing by case are different files
    expect(matchSaved([at('a', '/home/x/a.docx')], '/home/x/A.docx', '').here).toBeNull()
  })

  it('then for the same script at another address, the latest', () => {
    const files = [at('old', 'D:\\1.docx', new Date(0)), at('new', 'D:\\2.docx')]
    const m = matchSaved(files, PATH, fingerprint)
    expect(m.here).toBeNull()
    expect(m.elsewhere?.id).toBe('new')
  })

  it('says when a file can’t be used', () => {
    const newer = { id: 'n', text: JSON.stringify({ format: 3, address: PATH }) }
    expect(matchSaved([newer], PATH, '')).toMatchObject({ newer: true, here: null })
    expect(matchSaved([newer], 'C:\\else.docx', '').newer).toBe(false)
    expect(matchSaved([{ id: 'd', text: null }], PATH, '').damaged).toBe(true)
  })
})
