import { describe, expect, it } from 'vitest'
import { writeDocx } from '../../scripts/docx.ts'
import { fixtureScripts } from '../../scripts/fixtures.ts'
import { MIN_PANEL, smallestSide } from '../core/edit.ts'
import { openScript } from '../core/load.ts'
import { isValidTree, leafBoxes, type LayoutTree } from '../core/tree.ts'
import { differences } from './details.ts'
import { NO_TOOLS, panelTools, swapPanels, type Edit } from './tools.ts'

const inner = { x: 10, y: 10, w: 190, h: 277 }
const leaf = (...ids: number[]): LayoutTree => ({ kind: 'leaf', ids })
const split = (dir: 'rows' | 'cols', ...children: LayoutTree[]): LayoutTree => ({
  kind: 'split',
  dir,
  children,
  ratios: children.map(() => 1 / children.length),
})
/** Panel 1 above panels 2 and 3 side by side. */
const page = split('rows', leaf(1), split('cols', leaf(2), leaf(3)))

const ids = (tree: LayoutTree) => leafBoxes(tree, inner, 4).map((b) => b.leaf.ids)
const selected = ({ tree, leaf }: Edit) => ids(tree)[leaf]

describe('panelTools', () => {
  it('splits a panel and keeps it selected', () => {
    const { cols, rows, remove } = panelTools(page, 1, inner, 4)
    for (const edit of [cols!, rows!]) {
      expect(ids(edit.tree)).toEqual([[1], [2], [], [3]])
      expect(selected(edit)).toEqual([2])
    }
    expect(cols!.tree).not.toEqual(rows!.tree)
    expect(remove).toBeNull()
  })

  it('merges with a neighbour, or with the whole group beside it', () => {
    const top = panelTools(page, 0, inner, 4)
    expect(top.before).toBeNull()
    expect(top.after).toMatchObject({ towards: 'down', panels: [2, 3] })
    expect(selected(top.after!.edit)).toEqual([1, 2, 3])

    const last = panelTools(page, 2, inner, 4)
    expect(last.after).toBeNull()
    expect(last.before).toMatchObject({ towards: 'left', panels: [2] })
    expect(selected(last.before!.edit)).toEqual([2, 3])
  })

  it('selects the merged frame after a group before it', () => {
    const upside = split('rows', split('cols', leaf(1), leaf(2)), leaf(3))
    const { before } = panelTools(upside, 2, inner, 4)
    expect(before).toMatchObject({ towards: 'up', panels: [1, 2] })
    expect(selected(before!.edit)).toEqual([1, 2, 3])
  })

  it('separates a merged panel', () => {
    const { tree, leaf } = panelTools(page, 2, inner, 4).before!.edit
    expect(ids(panelTools(tree, leaf, inner, 4).cols!.tree)).toEqual([[1], [2], [3]])
  })

  it('deletes an added panel, or merges it away', () => {
    const { tree } = panelTools(page, 1, inner, 4).cols!
    const added = panelTools(tree, 2, inner, 4)
    expect(ids(added.remove!.tree)).toEqual([[1], [2], [3]])
    expect(selected(added.remove!)).toEqual([2])
    expect(selected(added.before!.edit)).toEqual([2])
    expect(panelTools(tree, 1, inner, 4).after).toMatchObject({ towards: 'right', panels: [] })
  })

  it('gives a panel its shape, and says which others changed', () => {
    const { horizontal, vertical } = panelTools(page, 0, inner, 4)
    expect(horizontal).toEqual({ kind: 'unchanged', edit: null })
    expect(vertical.kind).toBe('changed')
    const { tree, leaf, reshaped } = vertical.edit!
    const before = leafBoxes(page, inner, 4)
    const after = leafBoxes(tree, inner, 4)
    expect(after[leaf]!.rect.h).toBeGreaterThan(after[leaf]!.rect.w)
    const wide = (r: { w: number; h: number }) => r.w >= r.h
    const others = after.filter((b, i) => i !== leaf && wide(b.rect) !== wide(before[i]!.rect))
    expect(reshaped!.others).toEqual(others.map((b) => b.leaf.ids))
  })

  it('turns the group of the panel, not the others', () => {
    const t = panelTools(page, 1, inner, 4)
    expect(t).toMatchObject({ group: 'cols', siblings: [2, 3], groupCols: null })
    // Panels 2 and 3 stacked join the rows of the page
    expect(t.groupRows!.tree).toMatchObject({ dir: 'rows', children: [leaf(1), leaf(2), leaf(3)] })
  })

  it('swaps two panels and leaves the frames', () => {
    const { tree, leaf } = swapPanels(page, 0, 2)!
    expect(ids(tree)).toEqual([[3], [2], [1]])
    expect(ids(tree)[leaf]).toEqual([1])
    const rects = (t: LayoutTree) => leafBoxes(t, inner, 4).map((b) => b.rect)
    expect(rects(tree)).toEqual(rects(page))
    expect(swapPanels(page, 1, 1)).toBeNull()
    expect(swapPanels(page, 1, -1)).toBeNull()
  })

  it('offers nothing that can’t be done', () => {
    expect(panelTools(page, 9, inner, 4)).toEqual(NO_TOOLS)
    const small = { x: 0, y: 0, w: 2 * MIN_PANEL, h: 100 }
    const alone = panelTools(leaf(1), 0, small, 4)
    expect(alone).toMatchObject({
      cols: null,
      before: null,
      after: null,
      remove: null,
      groupCols: null,
      groupRows: null,
      swap: false,
    })
    expect(alone.rows).not.toBeNull()
  })
})

it('every tool on every panel of the fixtures gives a valid page', async () => {
  let applied = 0
  for (const s of fixtureScripts()) {
    const { chapter, proposals, options } = await openScript(writeDocx(s), 'x.docx', null)
    chapter.pages.forEach(({ panels }, i) => {
      const { proposals: all, inner } = proposals[i]!
      if (!all.length) return
      const { tree } = all[0]!
      const floor = Math.min(MIN_PANEL, smallestSide(tree, inner, options.gutter))
      ids(tree).forEach((_, k) => {
        const t = panelTools(tree, k, inner, options.gutter)
        const changing = [t.cols, t.rows, t.before?.edit, t.after?.edit, t.remove]
        const keeping = [t.horizontal.edit, t.vertical.edit, t.groupCols, t.groupRows]
        for (const edit of [...changing, ...keeping]) {
          if (!edit) continue
          applied++
          expect(isValidTree(edit.tree, panels.length)).toBe(true)
          expect(smallestSide(edit.tree, inner, options.gutter)).toBeGreaterThan(floor - 1e-6)
          // The panel worked on stays in the selected frame, and the page says what changed
          expect(selected(edit)).toContain(ids(tree)[k]![0])
          expect(differences(edit.tree).length > 0).toBe(changing.includes(edit))
        }
      })
    })
  }
  expect(applied).toBeGreaterThan(100)
})

describe('differences', () => {
  it('says what the layout changes of the script', () => {
    expect(differences(null)).toEqual([])
    expect(differences(page)).toEqual([])
    expect(differences(split('rows', leaf(3), leaf(), leaf(1, 2), leaf()))).toEqual([
      '2 added panels',
      'panels 1 + 2 in one frame',
      'read in the order 3, 1, 2',
    ])
  })
})
