import { describe, expect, it } from 'vitest'
import { writeDocx } from '../../scripts/docx.ts'
import { fixtureScripts } from '../../scripts/fixtures.ts'
import { MIN_PANEL, moveBorder, smallestSide, SNAPS } from './edit.ts'
import { judgeHints, pageFrame } from './layout.ts'
import { openScript } from './load.ts'
import { borders, isValidTree, leafBoxes, nodeAt, type LayoutTree, type Split } from './tree.ts'
import {
  chooseProposal,
  HISTORY,
  NEW_STATE,
  redo,
  setFrame,
  setLayout,
  shownLayout,
  undo,
  type PageState,
} from './work.ts'

const scripts = await Promise.all(
  fixtureScripts().map((s) => openScript(writeDocx(s), s.expected.file, null)),
)

const leaf = (id: number): LayoutTree => ({ kind: 'leaf', ids: [id] })
const pair = (ratio: number): LayoutTree => ({
  kind: 'split',
  dir: 'rows',
  children: [leaf(1), leaf(2)],
  ratios: [ratio, 1 - ratio],
})

describe('page history', () => {
  it('goes back to the proposal and forward again', () => {
    let s = setLayout(NEW_STATE, pair(0.4), pair(0.5))
    s = setLayout(s, pair(0.3), pair(0.4))
    expect(s.work.layout).toEqual(pair(0.3))
    s = undo(s)
    expect(s.work.layout).toEqual(pair(0.4))
    s = undo(s)
    expect(s.work.layout).toBeNull()
    expect(undo(s)).toBe(s)
    s = redo(redo(s))
    expect(s.work.layout).toEqual(pair(0.3))
    expect(redo(s)).toBe(s)
  })

  it('forgets what was undone when something else changes', () => {
    const undone = undo(setLayout(NEW_STATE, pair(0.4), pair(0.5)))
    expect(undone.redo).toHaveLength(1)
    expect(setLayout(undone, pair(0.6), pair(0.5)).redo).toEqual([])
    expect(chooseProposal(undone, 2).redo).toEqual([])
  })

  it('does not take a change that changes nothing', () => {
    expect(setLayout(NEW_STATE, pair(0.5), pair(0.5))).toBe(NEW_STATE)
    expect(setLayout(NEW_STATE, null, pair(0.5))).toBe(NEW_STATE)
    const edited = setLayout(NEW_STATE, pair(0.4), pair(0.5))
    expect(setLayout(edited, pair(0.4), pair(0.4))).toBe(edited)
  })

  it('can undo going back to the proposal', () => {
    const edited = setLayout(NEW_STATE, pair(0.4), pair(0.5))
    const back = setLayout(edited, null, pair(0.4))
    expect(back.work.layout).toBeNull()
    expect(undo(back).work.layout).toEqual(pair(0.4))
  })

  it('keeps the proposal while the page is the user’s', () => {
    const edited = setLayout(chooseProposal(NEW_STATE, 3), pair(0.4), pair(0.5))
    expect(chooseProposal(edited, 5)).toBe(edited)
    expect(edited.work.proposal).toBe(3)
  })

  it('undoes margins and layouts in the order they were made', () => {
    let s = setFrame(NEW_STATE, { margin: 15 })
    s = setLayout(s, pair(0.4), pair(0.5))
    s = setFrame(s, { gutter: 2 })
    expect(s.work).toMatchObject({ margin: 15, gutter: 2, layout: pair(0.4) })
    s = undo(s)
    expect(s.work).toMatchObject({ margin: 15, gutter: null, layout: pair(0.4) })
    s = undo(s)
    expect(s.work).toMatchObject({ margin: 15, layout: null })
    s = undo(s)
    expect(s.work).toEqual(NEW_STATE.work)
    s = redo(redo(redo(s)))
    expect(s.work).toMatchObject({ margin: 15, gutter: 2, layout: pair(0.4) })
    expect(setFrame(s, { margin: 15 })).toBe(s)
    // Back to the proposal is about the layout: the margins stay
    expect(setLayout(s, null, pair(0.4)).work).toMatchObject({ margin: 15, gutter: 2 })
  })

  it('remembers a limited number of changes', () => {
    let s: PageState = NEW_STATE
    for (let i = 0; i < HISTORY + 20; i++)
      s = setLayout(s, pair(0.3 + i / 1000), pair(0.2 + i / 1000))
    expect(s.undo).toHaveLength(HISTORY)
  })
})

describe('shownLayout', () => {
  it('judges the user’s layout on the same hints as the proposals', () => {
    for (const script of scripts) {
      script.proposals.forEach((page, i) => {
        if (!page.proposals.length) return expect(shownLayout(script, i)).toBeNull()
        page.proposals.forEach((p, proposal) => {
          const work = { ...NEW_STATE.work, proposal }
          const proposed = shownLayout(script, i, work)!
          expect(proposed.edited).toBe(false)
          expect(proposed.tree).toBe(p.tree)
          // The very same layout, as if the user had made it
          const mine = shownLayout(script, i, { ...work, layout: structuredClone(p.tree) })!
          expect(mine).toEqual({ ...proposed, edited: true })
        })
      })
    }
  })
})

describe('a page’s own margin and gutter', () => {
  it('give the same frame as the settings would, on that page', () => {
    for (const script of scripts) {
      const options = { ...script.options, margin: 18, gutter: 7 }
      script.chapter.pages.forEach((page, i) => {
        const tree = script.proposals[i]!.proposals[0]?.tree
        if (!tree) return
        const own = shownLayout(script, i, { ...NEW_STATE.work, margin: 18, gutter: 7 })!
        expect(own).toMatchObject({ tree, margin: 18, gutter: 7, edited: false })
        expect(own.inner).toEqual(pageFrame(page, options).inner)
        expect(own.hints).toEqual(judgeHints(page, tree, own.inner, 7))
      })
    }
  })
})

describe('borders', () => {
  it('lie between the panels, one less than the children of each group', () => {
    for (const script of scripts) {
      script.proposals.forEach((page) => {
        for (const { tree } of page.proposals) {
          const all = borders(tree, page.inner, 4)
          const panels = leafBoxes(tree, page.inner, 4)
          // In a tree every border joins two pieces: one less than the panels
          expect(all).toHaveLength(panels.length - 1)
          for (const { rect: b } of all)
            for (const { rect: p } of panels) {
              const overlapX = Math.min(b.x + b.w, p.x + p.w) - Math.max(b.x, p.x)
              const overlapY = Math.min(b.y + b.h, p.y + p.h) - Math.max(b.y, p.y)
              expect(Math.min(overlapX, overlapY)).toBeLessThan(1e-6)
            }
        }
      })
    }
  })

  it('end where they are dragged, at a snap, or at the smallest panel', () => {
    let exact = 0
    for (const script of scripts) {
      script.proposals.forEach((page, p) => {
        const tree = page.proposals[0]?.tree
        if (!tree) return
        const count = script.chapter.pages[p]!.panels.length
        borders(tree, page.inner, 4).forEach((b, k) => {
          for (const delta of [-300, -25, -3, 7, 40, 300]) {
            for (const snap of [true, false]) {
              const moved = moveBorder(tree, b.path, b.i, delta, page.inner, 4, snap)
              expect(isValidTree(moved, count)).toBe(true)
              const floor = Math.min(MIN_PANEL, smallestSide(tree, page.inner, 4))
              const smallest = smallestSide(moved, page.inner, 4)
              expect(smallest).toBeGreaterThanOrEqual(floor - 1e-6)
              const after = borders(moved, page.inner, 4)[k]!
              const by = b.dir === 'cols' ? after.rect.x - b.rect.x : after.rect.y - b.rect.y
              if (Math.abs(by - delta) < 1e-6) {
                exact++
                continue
              }
              const { ratios } = nodeAt(moved, b.path) as Split
              const share = ratios.slice(0, b.i + 1).reduce((x, y) => x + y, 0)
              const snapped = snap && SNAPS.some((s) => Math.abs(s - share) < 1e-9)
              expect(snapped || smallest < floor + 0.01 || Math.abs(delta) === 300).toBe(true)
            }
          }
        })
      })
    }
    expect(exact).toBeGreaterThan(100)
  })
})
