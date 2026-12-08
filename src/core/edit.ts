// Editing a page layout. Every operation is a pure function: it takes a tree and returns a new one,
// leaving the old one as it was (that is what undo keeps). An operation that can't apply returns
// the tree it was given. Script panels are never deleted, only merged: a page always shows every
// panel of the script once, and `scriptDiff` says how the layout differs from the script.

import {
  leafBoxes,
  nodeAt,
  ratiosFrom,
  rectAt,
  treeIds,
  type Leaf,
  type LayoutTree,
  type Rect,
  type Split,
} from './tree.ts'

/** The smallest a panel can be made, mm, along the direction it is split in. */
export const MIN_PANEL = 14

/** Where a dragged border snaps, as a share of its group: 1/6, 1/4, 1/3, 1/2, 2/3, 3/4, 5/6. */
export const SNAPS = [1 / 6, 1 / 4, 1 / 3, 1 / 2, 2 / 3, 3 / 4, 5 / 6]

const clone = (tree: LayoutTree): LayoutTree => structuredClone(tree)

const samePath = (a: number[], b: number[]) =>
  a.length === b.length && a.every((v, i) => v === b[i])

/** The shortest side of any panel, mm. */
export function smallestSide(tree: LayoutTree, inner: Rect, gutter: number): number {
  return Math.min(...leafBoxes(tree, inner, gutter).map(({ rect }) => Math.min(rect.w, rect.h)))
}

/**
 * The rule every operation keeps: no panel smaller than the minimum, or, on a page that already
 * has one, no panel smaller than that.
 */
function keepsMinimum(before: LayoutTree, after: LayoutTree, inner: Rect, gutter: number): boolean {
  const floor = Math.min(MIN_PANEL, smallestSide(before, inner, gutter))
  return smallestSide(after, inner, gutter) >= floor - 1e-9
}

/** Replaces the node at `path` in a tree that is already a copy. */
function replaceAt(tree: LayoutTree, path: number[], node: LayoutTree): LayoutTree {
  if (!path.length) return node
  const parent = nodeAt(tree, path.slice(0, -1)) as Split
  parent.children[path[path.length - 1]] = node
  return tree
}

/**
 * The same layout in its simplest form: a split inside a split of the same direction is
 * flattened into it, a split with one child becomes that child.
 */
export function normalizeTree(tree: LayoutTree): LayoutTree {
  if (tree.kind === 'leaf') return tree
  const children: LayoutTree[] = []
  const ratios: number[] = []
  tree.children.forEach((child, i) => {
    const c = normalizeTree(child)
    if (c.kind === 'split' && c.dir === tree.dir) {
      c.children.forEach((grandchild, j) => {
        children.push(grandchild)
        ratios.push(tree.ratios[i] * c.ratios[j])
      })
    } else {
      children.push(c)
      ratios.push(tree.ratios[i])
    }
  })
  if (children.length === 1) return children[0]
  const total = ratios.reduce((a, b) => a + b, 0)
  return { kind: 'split', dir: tree.dir, children, ratios: ratios.map((r) => r / total) }
}

/**
 * Splits a leaf in two halves, side by side (`cols`) or stacked (`rows`). A merged leaf is
 * separated, its panels shared between the halves; a single panel gets an added panel after it.
 * Not when the halves would be too small.
 */
export function splitLeaf(
  tree: LayoutTree,
  path: number[],
  dir: Split['dir'],
  inner: Rect,
  gutter: number,
): LayoutTree {
  const t = clone(tree)
  const leaf = nodeAt(t, path)
  if (!leaf || leaf.kind !== 'leaf') return tree
  const ids = leaf.ids
  const k = ids.length >= 2 ? Math.ceil(ids.length / 2) : ids.length
  const split: Split = {
    kind: 'split',
    dir,
    children: [
      { kind: 'leaf', ids: ids.slice(0, k) },
      { kind: 'leaf', ids: ids.slice(k) },
    ],
    ratios: [0.5, 0.5],
  }
  const result = normalizeTree(replaceAt(t, path, split))
  return keepsMinimum(tree, result, inner, gutter) ? result : tree
}

/**
 * Merges children `i` and `i + 1` of the split at `parentPath` into one leaf showing all their
 * panels. Merging a panel with an added one absorbs the added one.
 */
export function mergeSiblings(tree: LayoutTree, parentPath: number[], i: number): LayoutTree {
  const t = clone(tree)
  const parent = nodeAt(t, parentPath)
  if (!parent || parent.kind !== 'split' || i < 0 || i + 1 >= parent.children.length) return tree
  const ids = [...treeIds(parent.children[i]), ...treeIds(parent.children[i + 1])]
  parent.children.splice(i, 2, { kind: 'leaf', ids })
  parent.ratios.splice(i, 2, parent.ratios[i] + parent.ratios[i + 1])
  return normalizeTree(t)
}

/**
 * Deletes a panel added by the user. Script panels can't be deleted: they are merged instead.
 * Its space goes to its neighbours.
 */
export function deleteLeaf(
  tree: LayoutTree,
  path: number[],
  inner: Rect,
  gutter: number,
): LayoutTree {
  if (!path.length) return tree
  const t = clone(tree)
  const leaf = nodeAt(t, path)
  if (!leaf || leaf.kind !== 'leaf' || leaf.ids.length) return tree
  const parent = nodeAt(t, path.slice(0, -1)) as Split
  const i = path[path.length - 1]
  parent.children.splice(i, 1)
  parent.ratios.splice(i, 1)
  const total = parent.ratios.reduce((a, b) => a + b, 0)
  parent.ratios = parent.ratios.map((r) => r / total)
  // A group left with one panel joins the group around it, which gains a gutter: its other
  // panels shrink a little, so the minimum is restored where there is room
  const result = enforceMinimum(normalizeTree(t), inner, gutter)
  return keepsMinimum(tree, result, inner, gutter) ? result : tree
}

/** Swaps what two leaves show, leaving the frames where they are. */
export function swapLeaves(tree: LayoutTree, a: number[], b: number[]): LayoutTree {
  const t = clone(tree)
  const x = nodeAt(t, a)
  const y = nodeAt(t, b)
  if (!x || !y || x.kind !== 'leaf' || y.kind !== 'leaf' || samePath(a, b)) return tree
  ;[x.ids, y.ids] = [y.ids, x.ids]
  return t
}

/**
 * Makes every panel at least `min` mm along the direction of its split, where there is room,
 * keeping the proportions otherwise.
 */
export function enforceMinimum(
  tree: LayoutTree,
  inner: Rect,
  gutter: number,
  min = MIN_PANEL,
): LayoutTree {
  const t = clone(tree)
  const visit = (node: LayoutTree, r: Rect) => {
    if (node.kind === 'leaf') return
    const across = node.dir === 'cols'
    const available = (across ? r.w : r.h) - gutter * (node.children.length - 1)
    node.ratios = ratiosFrom(node.ratios, Math.max(0.01, min / available))
    let pos = across ? r.x : r.y
    node.children.forEach((child, i) => {
      const size = available * node.ratios[i]
      visit(
        child,
        across ? { x: pos, y: r.y, w: size, h: r.h } : { x: r.x, y: pos, w: r.w, h: size },
      )
      pos += size + gutter
    })
  }
  visit(t, { ...inner })
  return t
}

/** Puts the leaf at `path` and its siblings side by side (`cols`) or stacked (`rows`). */
export function arrangeGroup(
  tree: LayoutTree,
  path: number[],
  dir: Split['dir'],
  inner: Rect,
  gutter: number,
): LayoutTree {
  if (!path.length) return tree
  const parent = nodeAt(tree, path.slice(0, -1))
  if (!parent || parent.kind !== 'split' || parent.dir === dir) return tree
  const result = enforceMinimum(flipGroup(tree, path), inner, gutter)
  return keepsMinimum(tree, result, inner, gutter) ? result : tree
}

/** The group of the node at `path` turned the other way, proportions kept. */
function flipGroup(tree: LayoutTree, path: number[]): LayoutTree {
  const t = clone(tree)
  const parent = nodeAt(t, path.slice(0, -1)) as Split
  parent.dir = parent.dir === 'cols' ? 'rows' : 'cols'
  return normalizeTree(t)
}

/**
 * Moves the border after child `i` of the split at `path` by `delta` mm (right or down when
 * positive). Snaps to common shares of the group unless `snap` is false; never leaves a panel
 * under the minimum. Meant to be called on the tree as it was when the drag started.
 */
export function moveBorder(
  tree: LayoutTree,
  path: number[],
  i: number,
  delta: number,
  inner: Rect,
  gutter: number,
  snap = true,
): LayoutTree {
  const node = nodeAt(tree, path)
  if (!node || node.kind !== 'split' || i < 0 || i + 1 >= node.children.length) return tree
  const r = rectAt(tree, path, inner, gutter)
  const available = (node.dir === 'cols' ? r.w : r.h) - gutter * (node.children.length - 1)
  const pair = node.ratios[i] + node.ratios[i + 1]
  const min = Math.max(0.04, MIN_PANEL / available)
  if (pair < 2 * min) return tree
  let ratio = node.ratios[i] + delta / available
  if (snap) {
    const before = node.ratios.slice(0, i).reduce((a, b) => a + b, 0)
    const target = SNAPS.find((s) => Math.abs(before + ratio - s) < 0.02)
    if (target !== undefined) ratio = target - before
  }
  ratio = Math.max(min, Math.min(pair - min, ratio))
  const withRatio = (x: number) => {
    const t = clone(tree)
    const n = nodeAt(t, path) as Split
    n.ratios[i] = x
    n.ratios[i + 1] = pair - x
    return t
  }
  const result = withRatio(ratio)
  if (keepsMinimum(tree, result, inner, gutter)) return result
  // A panel inside the group would get too small: stop at the last point that keeps the minimum
  const start = node.ratios[i]
  let lo = 0
  let hi = 1
  for (let step = 0; step < 30; step++) {
    const mid = (lo + hi) / 2
    if (keepsMinimum(tree, withRatio(start + (ratio - start) * mid), inner, gutter)) lo = mid
    else hi = mid
  }
  return withRatio(start + (ratio - start) * lo)
}

// ---- Panel shape ----

export type Orientation = 'horizontal' | 'vertical'

export type ShapeResult =
  /** The panel already has that shape. */
  | { kind: 'unchanged' }
  /** Not possible without upsetting the page. */
  | { kind: 'impossible' }
  | {
      kind: 'changed'
      tree: LayoutTree
      /** `ratios`: only the proportions of its group changed; `rotated`: the group was turned. */
      how: 'ratios' | 'rotated'
      /** The other leaves, by reading order, whose orientation changed too. */
      reshaped: number[]
    }

/** A clear shape: one side at least 1.25 times the other. */
const CLEAR = 1.25

const elongation = (r: Rect, want: Orientation) => (want === 'horizontal' ? r.w / r.h : r.h / r.w)

/** Changes only the proportions of the leaf's group to give it the shape; `null` if it can't. */
function reshapeByRatios(
  tree: LayoutTree,
  k: number,
  want: Orientation,
  inner: Rect,
  gutter: number,
): LayoutTree | null {
  const t = clone(tree)
  const box = leafBoxes(t, inner, gutter)[k]
  if (elongation(box.rect, want) >= CLEAR) return t
  if (!box.path.length) return null
  const idx = box.path[box.path.length - 1]
  const parentPath = box.path.slice(0, -1)
  const parent = nodeAt(t, parentPath) as Split
  const pr = rectAt(t, parentPath, inner, gutter)
  const across = parent.dir === 'cols'
  const n = parent.children.length
  const available = (across ? pr.w : pr.h) - gutter * (n - 1)
  const cross = across ? pr.h : pr.w
  // Aim for a side 1.5 times the other
  const aim = 1.5
  const size =
    want === 'horizontal'
      ? across
        ? cross * aim
        : cross / aim
      : across
        ? cross / aim
        : cross * aim
  const min = Math.max(0.04, MIN_PANEL / available)
  const ratio = Math.max(min, Math.min(1 - min * (n - 1), size / available))
  const scale = (1 - ratio) / (1 - parent.ratios[idx])
  parent.ratios = parent.ratios.map((r, i) => (i === idx ? ratio : r * scale))
  return elongation(leafBoxes(t, inner, gutter)[k].rect, want) >= CLEAR ? t : null
}

/**
 * Makes the leaf at `path` horizontal or vertical, in the way that changes the page least: first
 * only the proportions of its group, then turning the group. Says which other panels changed shape.
 */
export function setShape(
  tree: LayoutTree,
  path: number[],
  want: Orientation,
  inner: Rect,
  gutter: number,
): ShapeResult {
  const before = leafBoxes(tree, inner, gutter)
  const k = before.findIndex((b) => samePath(b.path, path))
  if (k < 0) return { kind: 'impossible' }
  if (elongation(before[k].rect, want) >= CLEAR) return { kind: 'unchanged' }
  const orientation = (r: Rect) => (r.w >= r.h ? 'h' : 'v')

  const tries: { tree: LayoutTree | null; how: 'ratios' | 'rotated'; cost: number }[] = [
    { tree: reshapeByRatios(tree, k, want, inner, gutter), how: 'ratios', cost: 0 },
  ]
  if (path.length) {
    tries.push({
      tree: reshapeByRatios(flipGroup(tree, path), k, want, inner, gutter),
      how: 'rotated',
      cost: 1,
    })
  }
  let best: (ShapeResult & { kind: 'changed' }) | null = null
  let bestScore = Infinity
  for (const attempt of tries) {
    if (!attempt.tree) continue
    const result = enforceMinimum(attempt.tree, inner, gutter)
    const after = leafBoxes(result, inner, gutter)
    // The minimum size undid the shape, or the change made another panel too small
    if (elongation(after[k].rect, want) < CLEAR - 1e-9) continue
    if (!keepsMinimum(tree, result, inner, gutter)) continue
    const reshaped = after
      .map((b, i) => (i !== k && orientation(b.rect) !== orientation(before[i].rect) ? i : -1))
      .filter((i) => i >= 0)
    const score = reshaped.length * 10 + attempt.cost
    if (score < bestScore) {
      bestScore = score
      best = { kind: 'changed', tree: result, how: attempt.how, reshaped }
    }
  }
  return best ?? { kind: 'impossible' }
}

// ---- Comparing with the script ----

export type ScriptDiff = {
  /** Panels added by the user. */
  added: number
  /** The script panels shown together in one frame, by group. */
  merged: number[][]
  /** The script panels in reading order. */
  order: number[]
  /** Whether the reading order is the script's. */
  inOrder: boolean
}

/** How a layout differs from the script it lays out. */
export function scriptDiff(tree: LayoutTree): ScriptDiff {
  const leaves: Leaf[] = []
  const visit = (node: LayoutTree) => {
    if (node.kind === 'leaf') leaves.push(node)
    else node.children.forEach(visit)
  }
  visit(tree)
  const order = leaves.flatMap((l) => l.ids)
  return {
    added: leaves.filter((l) => !l.ids.length).length,
    merged: leaves.filter((l) => l.ids.length > 1).map((l) => [...l.ids]),
    order,
    inOrder: order.every((v, i) => i === 0 || v > order[i - 1]),
  }
}

/** Whether a layout shows the script as it is: no added or merged panels, the script's order. */
export function matchesScript(diff: ScriptDiff): boolean {
  return diff.added === 0 && diff.merged.length === 0 && diff.inOrder
}
