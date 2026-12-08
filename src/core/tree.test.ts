import { describe, expect, it } from 'vitest'
import { isValidTree, leafBoxes, panelRects, treeIds, type LayoutTree } from './tree.ts'

const leaf = (...ids: number[]): LayoutTree => ({ kind: 'leaf', ids })

// "The first panel takes 2/3; below it, panels 2 and 3 side by side"
const example: LayoutTree = {
  kind: 'split',
  dir: 'rows',
  ratios: [2 / 3, 1 / 3],
  children: [
    leaf(1),
    { kind: 'split', dir: 'cols', ratios: [0.5, 0.5], children: [leaf(2), leaf(3)] },
  ],
}

const inner = { x: 10, y: 10, w: 190, h: 277 }

describe('leafBoxes and panelRects', () => {
  it('splits the space left after the gutters, in reading order', () => {
    const boxes = leafBoxes(example, inner, 4)
    expect(boxes.map((b) => b.path)).toEqual([[0], [1, 0], [1, 1]])
    const [one, two, three] = boxes.map((b) => b.rect)
    expect(one).toEqual({ x: 10, y: 10, w: 190, h: (273 * 2) / 3 })
    expect(two.y).toBeCloseTo(10 + 182 + 4)
    expect(two.h).toBeCloseTo(91)
    expect(two.w).toBeCloseTo(93)
    expect(three.x).toBeCloseTo(10 + 93 + 4)
    expect(three.x + three.w).toBeCloseTo(200)
  })

  it('gives merged panels the same rectangle and skips added ones', () => {
    const tree: LayoutTree = {
      kind: 'split',
      dir: 'cols',
      ratios: [0.5, 0.5],
      children: [leaf(1, 2), leaf()],
    }
    const rects = panelRects(tree, inner, 4, 2)
    expect(rects[0]).toBeNull()
    expect(rects[1]).toBe(rects[2])
    expect(rects[1]).toEqual({ x: 10, y: 10, w: 93, h: 277 })
  })

  it('lists the panels in reading order', () => {
    expect(treeIds(example)).toEqual([1, 2, 3])
  })
})

describe('isValidTree', () => {
  it('accepts a tree that shows every panel once', () => {
    expect(isValidTree(example, 3)).toBe(true)
    expect(isValidTree(leaf(1), 1)).toBe(true)
  })

  it.each<[string, LayoutTree, number]>([
    ['a panel missing', example, 4],
    ['a panel twice', { ...example, children: [leaf(1, 2), example.children[1]] }, 3],
    ['ratios not summing to 1', { ...example, ratios: [0.5, 0.4] }, 3],
    ['a ratio not positive', { ...example, ratios: [1.2, -0.2] }, 3],
    ['a split with one child', { kind: 'split', dir: 'rows', ratios: [1], children: [leaf(1)] }, 1],
    ['ratios and children out of step', { ...example, ratios: [1] }, 3],
  ])('refuses %s', (_, tree, count) => {
    expect(isValidTree(tree, count)).toBe(false)
  })
})
