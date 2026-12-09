// A page layout is a tree of splits: the page is split into rows or columns, each of which can
// be split the other way, down to the leaves, which are panels. Dragging a border changes one
// ratio, the gutter is always even, and reading order is the order of the leaves.

/** Millimetres. */
export type Rect = { x: number; y: number; w: number; h: number }

export type Leaf = {
  kind: 'leaf'
  /**
   * The script panels the leaf shows, by position on the page (1 is the first): `[2]` normally,
   * `[2, 3]` when two are merged, `[]` for a panel added by the user.
   */
  ids: number[]
}

export type Split = {
  kind: 'split'
  /** `rows` stacks the children top to bottom, `cols` puts them side by side. */
  dir: 'rows' | 'cols'
  /** At least two. */
  children: LayoutTree[]
  /** Each child's share of the space left after the gutters; positive, summing to 1. */
  ratios: number[]
}

export type LayoutTree = Leaf | Split

/** An A4 sheet in portrait; a double page is two side by side. */
export const PAGE_SIZE = { w: 210, h: 297 }

export type LeafBox = { leaf: Leaf; rect: Rect; /** Child indexes from the root. */ path: number[] }

/** Every leaf with its rectangle, in reading order. */
export function leafBoxes(tree: LayoutTree, inner: Rect, gutter: number): LeafBox[] {
  const out: LeafBox[] = []
  const visit = (node: LayoutTree, r: Rect, path: number[]) => {
    if (node.kind === 'leaf') {
      out.push({ leaf: node, rect: r, path })
      return
    }
    const across = node.dir === 'cols'
    const available = (across ? r.w : r.h) - gutter * (node.children.length - 1)
    let pos = across ? r.x : r.y
    node.children.forEach((child, i) => {
      const size = available * node.ratios[i]
      visit(
        child,
        across ? { x: pos, y: r.y, w: size, h: r.h } : { x: r.x, y: pos, w: r.w, h: size },
        [...path, i],
      )
      pos += size + gutter
    })
  }
  visit(tree, { ...inner }, [])
  return out
}

/** A border that can be dragged: the gutter after child `i` of the split at `path`. */
export type Border = {
  path: number[]
  i: number
  dir: Split['dir']
  /** The gutter, mm. */
  rect: Rect
  /** The thickness of what is on each side of it, mm. */
  before: number
  after: number
}

/** Every border of a layout, the outer ones first. */
export function borders(tree: LayoutTree, inner: Rect, gutter: number): Border[] {
  const out: Border[] = []
  const visit = (node: LayoutTree, path: number[]) => {
    if (node.kind === 'leaf') return
    const across = node.dir === 'cols'
    const rects = node.children.map((_, i) => rectAt(tree, [...path, i], inner, gutter))
    rects.slice(0, -1).forEach((r, i) => {
      const next = rects[i + 1]
      out.push({
        path,
        i,
        dir: node.dir,
        rect: across
          ? { x: r.x + r.w, y: r.y, w: gutter, h: r.h }
          : { x: r.x, y: r.y + r.h, w: r.w, h: gutter },
        before: across ? r.w : r.h,
        after: across ? next.w : next.h,
      })
    })
    node.children.forEach((child, i) => visit(child, [...path, i]))
  }
  visit(tree, [])
  return out
}

/** The rectangle of each script panel, by position (index 0 unused); merged panels share one. */
export function panelRects(
  tree: LayoutTree,
  inner: Rect,
  gutter: number,
  count: number,
): (Rect | null)[] {
  const rects: (Rect | null)[] = Array.from({ length: count + 1 }, () => null)
  for (const { leaf, rect } of leafBoxes(tree, inner, gutter)) {
    for (const id of leaf.ids) rects[id] = rect
  }
  return rects
}

/** The script panels in reading order. */
export function treeIds(tree: LayoutTree): number[] {
  return tree.kind === 'leaf' ? [...tree.ids] : tree.children.flatMap(treeIds)
}

/**
 * Whether a tree is well formed and shows each of the page's `count` script panels exactly once.
 * Splits have two or more children and positive ratios summing to 1.
 */
export function isValidTree(tree: LayoutTree, count: number): boolean {
  const ids: number[] = []
  const check = (node: LayoutTree): boolean => {
    if (node.kind === 'leaf') {
      if (!Array.isArray(node.ids) || node.ids.some((i) => !Number.isInteger(i))) return false
      ids.push(...node.ids)
      return true
    }
    if (node.kind !== 'split' || (node.dir !== 'rows' && node.dir !== 'cols')) return false
    if (node.children.length < 2 || node.ratios.length !== node.children.length) return false
    if (node.ratios.some((r) => !(r > 0))) return false
    if (Math.abs(node.ratios.reduce((a, b) => a + b, 0) - 1) > 1e-6) return false
    return node.children.every(check)
  }
  if (!check(tree)) return false
  ids.sort((a, b) => a - b)
  return ids.length === count && ids.every((v, i) => v === i + 1)
}

/** Shares proportional to `weights`, none below `min` (or below 0.8/k when k shares can't all). */
export function ratiosFrom(weights: number[], min: number): number[] {
  const k = weights.length
  min = Math.min(min, 0.8 / k)
  const total = weights.reduce((a, b) => a + b, 0)
  let ratios = weights.map((x) => x / total)
  for (let i = 0; i < 6; i++) {
    let deficit = 0
    let free = 0
    ratios.forEach((x) => {
      if (x < min) deficit += min - x
      else free += x - min
    })
    if (deficit < 1e-9 || free <= 0) break
    ratios = ratios.map((x) => (x < min ? min : x - ((x - min) / free) * deficit))
  }
  return ratios
}

/** The node at a path of child indexes; `null` when the path leads nowhere. */
export function nodeAt(tree: LayoutTree, path: number[]): LayoutTree | null {
  let node: LayoutTree = tree
  for (const i of path) {
    if (node.kind !== 'split' || !node.children[i]) return null
    node = node.children[i]
  }
  return node
}

/** The rectangle of the node at a path. */
export function rectAt(tree: LayoutTree, path: number[], inner: Rect, gutter: number): Rect {
  let r = { ...inner }
  let node = tree
  for (const i of path) {
    if (node.kind !== 'split') break
    const across = node.dir === 'cols'
    const available = (across ? r.w : r.h) - gutter * (node.children.length - 1)
    let offset = 0
    for (let j = 0; j < i; j++) offset += available * node.ratios[j] + gutter
    const size = available * node.ratios[i]
    r = across
      ? { x: r.x + offset, y: r.y, w: size, h: r.h }
      : { x: r.x, y: r.y + offset, w: r.w, h: size }
    node = node.children[i]
  }
  return r
}
