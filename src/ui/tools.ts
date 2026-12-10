// What can be done to the selected panel, worked out before it is asked: each tool comes with the
// page it would give, or `null` when it can't apply, so a button that does nothing is never offered.

import {
  arrangeGroup,
  deleteLeaf,
  mergeSiblings,
  setShape,
  splitLeaf,
  swapLeaves,
  type Orientation,
} from '../core/edit.ts'
import { leafBoxes, nodeAt, treeIds, type LayoutTree, type Rect } from '../core/tree.ts'

/** What giving a panel its shape did to the rest of the page. */
export type Reshaped = {
  /** Its group was turned; otherwise only its proportions changed. */
  turned: boolean
  /** The other frames that changed shape, each with its script panels. */
  others: number[][]
}

/** A page after an operation, and the panel to select in it, by reading order. */
export type Edit = { tree: LayoutTree; leaf: number; reshaped?: Reshaped }

export type ShapeTool =
  { kind: 'unchanged' | 'impossible'; edit: null } | { kind: 'changed'; edit: Edit }

export type Merge = {
  towards: 'left' | 'right' | 'up' | 'down'
  /** The script panels on that side: several for a group, none for an added panel. */
  panels: number[]
  edit: Edit
}

export type PanelTools = {
  /** How the panel's group is laid out, and all its script panels; none for a panel alone. */
  group: 'rows' | 'cols'
  siblings: number[]
  /** Split in two, side by side and stacked. */
  cols: Edit | null
  rows: Edit | null
  /** Merged with what is before or after it in its group. */
  before: Merge | null
  after: Merge | null
  /** Deleted: only a panel the user added. */
  remove: Edit | null
  horizontal: ShapeTool
  vertical: ShapeTool
  /** Its group side by side and stacked: one of the two is how it is now. */
  groupCols: Edit | null
  groupRows: Edit | null
  /** There is another panel to swap with. */
  swap: boolean
}

const NO_SHAPE: ShapeTool = { kind: 'impossible', edit: null }

export const NO_TOOLS: PanelTools = {
  group: 'cols',
  siblings: [],
  cols: null,
  rows: null,
  before: null,
  after: null,
  remove: null,
  horizontal: NO_SHAPE,
  vertical: NO_SHAPE,
  groupCols: null,
  groupRows: null,
  swap: false,
}

const leaves = (tree: LayoutTree): number =>
  tree.kind === 'leaf' ? 1 : tree.children.reduce((n, c) => n + leaves(c), 0)

export function panelTools(
  tree: LayoutTree,
  leaf: number,
  inner: Rect,
  gutter: number,
): PanelTools {
  const boxes = leafBoxes(tree, inner, gutter)
  const box = boxes[leaf]
  if (!box) return NO_TOOLS
  const { path } = box
  // An operation that can't apply gives back the tree it was given
  const edit = (after: LayoutTree, select: number): Edit | null =>
    after === tree ? null : { tree: after, leaf: select }

  const group = path.slice(0, -1)
  const at = path[path.length - 1] ?? 0
  const parent = path.length ? nodeAt(tree, group) : null
  const merge = (by: -1 | 1): Merge | null => {
    const other = parent?.kind === 'split' ? parent.children[at + by] : undefined
    if (parent?.kind !== 'split' || !other) return null
    const across = parent.dir === 'cols'
    const merged = edit(
      mergeSiblings(tree, group, by < 0 ? at - 1 : at),
      by < 0 ? leaf - leaves(other) : leaf,
    )
    return (
      merged && {
        towards: by < 0 ? (across ? 'left' : 'up') : across ? 'right' : 'down',
        panels: treeIds(other),
        edit: merged,
      }
    )
  }

  const shape = (want: Orientation): ShapeTool => {
    const result = setShape(tree, path, want, inner, gutter)
    if (result.kind !== 'changed') return { kind: result.kind, edit: null }
    const others = result.reshaped.map((i) => boxes[i]!.leaf.ids)
    const reshaped = { turned: result.how === 'rotated', others }
    return { kind: 'changed', edit: { tree: result.tree, leaf, reshaped } }
  }

  return {
    group: parent?.kind === 'split' ? parent.dir : 'cols',
    siblings: parent ? treeIds(parent) : [],
    cols: edit(splitLeaf(tree, path, 'cols', inner, gutter), leaf),
    rows: edit(splitLeaf(tree, path, 'rows', inner, gutter), leaf),
    before: merge(-1),
    after: merge(1),
    remove: edit(deleteLeaf(tree, path, inner, gutter), Math.max(0, leaf - 1)),
    horizontal: shape('horizontal'),
    vertical: shape('vertical'),
    groupCols: edit(arrangeGroup(tree, path, 'cols', inner, gutter), leaf),
    groupRows: edit(arrangeGroup(tree, path, 'rows', inner, gutter), leaf),
    swap: boxes.length > 1,
  }
}

/**
 * The page with what two frames show swapped, the frames staying as they are. The panel stays
 * selected, where it went. `null` when there is nothing to swap.
 */
export function swapPanels(tree: LayoutTree, a: number, b: number): Edit | null {
  // Any rectangle does: only the paths count
  const boxes = leafBoxes(tree, { x: 0, y: 0, w: 1, h: 1 }, 0)
  const [x, y] = [boxes[a], boxes[b]]
  if (!x || !y || a === b || (!x.leaf.ids.length && !y.leaf.ids.length)) return null
  return { tree: swapLeaves(tree, x.path, y.path), leaf: b }
}
