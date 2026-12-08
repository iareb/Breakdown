import { describe, expect, it } from 'vitest'
import { writeDocx } from '../../scripts/docx.ts'
import { fixtureScripts } from '../../scripts/fixtures.ts'
import { readDocx } from './docx.ts'
import {
  arrangeGroup,
  deleteLeaf,
  enforceMinimum,
  matchesScript,
  mergeSiblings,
  MIN_PANEL,
  moveBorder,
  normalizeTree,
  scriptDiff,
  setShape,
  smallestSide,
  splitLeaf,
  swapLeaves,
} from './edit.ts'
import { proposeChapter } from './layout.ts'
import { parseScript } from './parse.ts'
import { isValidTree, leafBoxes, nodeAt, treeIds, type LayoutTree, type Split } from './tree.ts'

const leaf = (...ids: number[]): LayoutTree => ({ kind: 'leaf', ids })
const split = (dir: Split['dir'], ratios: number[], ...children: LayoutTree[]): LayoutTree => ({
  kind: 'split',
  dir,
  ratios,
  children,
})

const inner = { x: 10, y: 10, w: 190, h: 277 }
const G = 4

// Panel 1 on top (2/3), panels 2 and 3 side by side below
const page = split('rows', [2 / 3, 1 / 3], leaf(1), split('cols', [0.5, 0.5], leaf(2), leaf(3)))

const sides = (tree: LayoutTree) => leafBoxes(tree, inner, G).map((b) => b.rect)

describe('normalizeTree', () => {
  it('flattens splits of the same direction and drops splits with one child', () => {
    const nested = split('rows', [0.5, 0.5], leaf(1), split('rows', [0.5, 0.5], leaf(2), leaf(3)))
    expect(normalizeTree(nested)).toEqual(
      split('rows', [0.5, 0.25, 0.25], leaf(1), leaf(2), leaf(3)),
    )
    expect(normalizeTree(split('cols', [1], leaf(1)))).toEqual(leaf(1))
  })
})

describe('splitLeaf', () => {
  it('adds an empty panel after a single one', () => {
    const t = splitLeaf(page, [0], 'cols', inner, G)
    expect(t).toEqual(
      split(
        'rows',
        [2 / 3, 1 / 3],
        split('cols', [0.5, 0.5], leaf(1), leaf()),
        split('cols', [0.5, 0.5], leaf(2), leaf(3)),
      ),
    )
  })

  it('separates merged panels, and joins a split in the same direction as its parent', () => {
    const merged = split('rows', [0.5, 0.5], leaf(1, 2, 3), leaf(4))
    expect(splitLeaf(merged, [0], 'rows', inner, G)).toEqual(
      split('rows', [0.25, 0.25, 0.5], leaf(1, 2), leaf(3), leaf(4)),
    )
  })

  it('splits a whole-page panel', () => {
    expect(splitLeaf(leaf(1), [], 'rows', inner, G)).toEqual(
      split('rows', [0.5, 0.5], leaf(1), leaf()),
    )
  })

  it('refuses halves under the minimum size', () => {
    let t: LayoutTree = leaf(1)
    for (let i = 0; i < 6; i++) t = splitLeaf(t, [0], 'cols', inner, G)
    expect(smallestSide(t, inner, G)).toBeGreaterThanOrEqual(MIN_PANEL)
    expect(splitLeaf(t, [0], 'cols', inner, G)).toBe(t)
  })
})

describe('mergeSiblings, deleteLeaf and swapLeaves', () => {
  it('merges two neighbours into one frame showing both', () => {
    expect(mergeSiblings(page, [1], 0)).toEqual(split('rows', [2 / 3, 1 / 3], leaf(1), leaf(2, 3)))
    expect(mergeSiblings(page, [], 0)).toEqual(leaf(1, 2, 3))
  })

  it('absorbs an added panel when merging with it', () => {
    const t = splitLeaf(page, [0], 'cols', inner, G)
    expect(mergeSiblings(t, [0], 0)).toEqual(page)
  })

  it('deletes only added panels', () => {
    const t = splitLeaf(page, [1, 1], 'cols', inner, G)
    expect(treeIds(t)).toEqual([1, 2, 3])
    const back = deleteLeaf(t, [1, 2], inner, G)
    expect(scriptDiff(back)).toMatchObject({ added: 0, order: [1, 2, 3] })
    // The added panel's space goes to its neighbours, in proportion
    expect((nodeAt(back, [1]) as Split).ratios).toEqual([2 / 3, 1 / 3])
    expect(deleteLeaf(page, [1, 0], inner, G)).toBe(page)
    expect(deleteLeaf(page, [], inner, G)).toBe(page)
  })

  it('swaps what two frames show', () => {
    const t = swapLeaves(page, [0], [1, 1])
    expect(treeIds(t)).toEqual([3, 2, 1])
    expect(sides(t)).toEqual(sides(page))
  })
})

describe('moveBorder', () => {
  it('moves a border by millimetres, snapping to common shares', () => {
    // The page's border between rows sits at 2/3; 10 mm down is free, 2 mm away from 3/4 snaps
    const free = moveBorder(page, [], 0, 10, inner, G, false) as Split
    expect(free.ratios[0]).toBeCloseTo(2 / 3 + 10 / 273)
    const near = (3 / 4 - 2 / 3) * 273 - 3
    expect((moveBorder(page, [], 0, near, inner, G) as Split).ratios[0]).toBeCloseTo(3 / 4)
    expect((moveBorder(page, [], 0, near, inner, G, false) as Split).ratios[0]).not.toBeCloseTo(
      3 / 4,
    )
  })

  it('stops at the minimum size and leaves the original tree alone', () => {
    const copy = structuredClone(page)
    const t = moveBorder(page, [], 0, 1000, inner, G)
    expect(sides(t)[1].h).toBeCloseTo(MIN_PANEL)
    expect(page).toEqual(copy)
  })

  it('stops before a panel inside the group gets too small', () => {
    // Four columns in the bottom row: dragging the row border left would not shrink them,
    // but dragging the middle column border far right squeezes the column of three stacked
    const t = split(
      'cols',
      [0.5, 0.5],
      split('rows', [1 / 3, 1 / 3, 1 / 3], leaf(1), leaf(2), leaf(3)),
      split('rows', [0.5, 0.5], leaf(4), split('cols', [0.5, 0.5], leaf(5), leaf(6))),
    )
    const moved = moveBorder(t, [], 0, 1000, inner, G)
    expect(smallestSide(moved, inner, G)).toBeGreaterThanOrEqual(MIN_PANEL - 1e-6)
  })
})

describe('arrangeGroup and setShape', () => {
  it('puts a group side by side or stacked', () => {
    const t = arrangeGroup(page, [1, 0], 'rows', inner, G) as Split
    expect(t.children).toEqual([leaf(1), leaf(2), leaf(3)])
    expect(t.dir).toBe('rows')
    t.ratios.forEach((r, i) => expect(r).toBeCloseTo([2 / 3, 1 / 6, 1 / 6][i]))
    expect(arrangeGroup(page, [1, 0], 'cols', inner, G)).toBe(page)
  })

  it('leaves a panel that already has the shape', () => {
    const rows = split('rows', [0.5, 0.5], leaf(1), leaf(2))
    expect(setShape(rows, [0], 'horizontal', inner, G)).toEqual({ kind: 'unchanged' })
  })

  it('changes proportions first', () => {
    // Panels 2 and 3 are 93 × 91: nearly square. Vertical means narrower: panel 3 gets
    // narrower within its row, panel 2 wider (and stays horizontal)
    const result = setShape(page, [1, 1], 'vertical', inner, G)
    expect(result).toMatchObject({ kind: 'changed', how: 'ratios' })
    if (result.kind !== 'changed') return
    const [, , three] = sides(result.tree)
    expect(three.h / three.w).toBeGreaterThanOrEqual(1.25)
    expect(result.reshaped).toEqual([])
  })

  it('turns the group when proportions are not enough', () => {
    // Two tall columns: panel 1 can only become horizontal if they become rows
    const cols = split('cols', [0.5, 0.5], leaf(1), leaf(2))
    const result = setShape(cols, [0], 'horizontal', inner, G)
    expect(result).toMatchObject({ kind: 'changed', how: 'rotated', reshaped: [1] })
  })

  it('says when it is impossible', () => {
    expect(setShape(leaf(1), [], 'horizontal', inner, G)).toEqual({ kind: 'impossible' })
    expect(setShape(page, [5], 'horizontal', inner, G)).toEqual({ kind: 'impossible' })
  })
})

describe('enforceMinimum', () => {
  it('makes thin panels as wide as the minimum where there is room', () => {
    const thin = split('cols', [0.02, 0.98], leaf(1), leaf(2))
    expect(sides(enforceMinimum(thin, inner, G))[0].w).toBeCloseTo(MIN_PANEL)
  })
})

describe('scriptDiff', () => {
  it('reports added and merged panels and the reading order', () => {
    expect(matchesScript(scriptDiff(page))).toBe(true)
    const edited = swapLeaves(
      splitLeaf(mergeSiblings(page, [1], 0), [0], 'cols', inner, G),
      [0, 0],
      [1],
    )
    expect(scriptDiff(edited)).toEqual({
      added: 1,
      merged: [[2, 3]],
      order: [2, 3, 1],
      inOrder: false,
    })
    expect(matchesScript(scriptDiff(edited))).toBe(false)
  })
})

/** A small seeded random generator (mulberry32), so the random test is the same on every run. */
function random(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

describe('random editing', () => {
  it('never gives an invalid tree or breaks the minimum size, on every generated page', async () => {
    const rnd = random(20261208)
    const pick = <T>(xs: T[]) => xs[Math.floor(rnd() * xs.length)]
    let steps = 0
    const changed: Record<string, number> = {}
    for (const script of fixtureScripts()) {
      const chapter = parseScript(await readDocx(writeDocx(script)))
      proposeChapter(chapter).forEach((result, p) => {
        const count = chapter.pages[p].panels.length
        if (!count) return
        const { inner: box } = result
        let tree = result.proposals[0].tree
        for (let i = 0; i < 150; i++) {
          const leaves = leafBoxes(tree, box, G).map((b) => b.path)
          const at = pick(leaves)
          const splits: number[][] = []
          const walk = (n: LayoutTree, path: number[]) => {
            if (n.kind === 'split') {
              splits.push(path)
              n.children.forEach((c, j) => walk(c, [...path, j]))
            }
          }
          walk(tree, [])
          const before = tree
          const floor = Math.min(MIN_PANEL, smallestSide(before, box, G))
          const op = pick(['split', 'merge', 'delete', 'swap', 'arrange', 'shape', 'border'])
          if (op === 'split') tree = splitLeaf(tree, at, pick(['rows', 'cols']), box, G)
          else if (op === 'delete') tree = deleteLeaf(tree, at, box, G)
          else if (op === 'swap') tree = swapLeaves(tree, at, pick(leaves))
          else if (op === 'arrange') tree = arrangeGroup(tree, at, pick(['rows', 'cols']), box, G)
          else if (op === 'shape') {
            const r = setShape(tree, at, pick(['horizontal', 'vertical']), box, G)
            if (r.kind === 'changed') tree = r.tree
          } else if (splits.length) {
            const s = pick(splits)
            const node = nodeAt(tree, s) as Split
            const i = Math.floor(rnd() * (node.children.length - 1))
            if (op === 'merge') tree = mergeSiblings(tree, s, i)
            else tree = moveBorder(tree, s, i, (rnd() - 0.5) * 200, box, G, rnd() < 0.5)
          }
          steps++
          if (tree !== before) changed[op] = (changed[op] ?? 0) + 1
          expect(isValidTree(tree, count), `${op} on ${script.expected.file}`).toBe(true)
          expect(
            smallestSide(tree, box, G),
            `${op} on ${script.expected.file}`,
          ).toBeGreaterThanOrEqual(floor - 1e-6)
        }
      })
    }
    expect(steps).toBeGreaterThan(4000)
    // Every kind of operation really changed layouts, many times
    for (const op of ['split', 'merge', 'delete', 'swap', 'arrange', 'shape', 'border'])
      expect(changed[op], op).toBeGreaterThan(50)
  })
})
