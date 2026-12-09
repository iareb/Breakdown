// What can be done to the selected panel, worked out before it is asked: each tool comes with the
// page it would give, or `null` when it can't apply, so a button that does nothing is never offered.

import { deleteLeaf, mergeSiblings, splitLeaf } from '../core/edit.ts'
import { leafBoxes, nodeAt, treeIds, type LayoutTree, type Rect } from '../core/tree.ts'

/** A page after an operation, and the panel to select in it, by reading order. */
export type Edit = { tree: LayoutTree; leaf: number }

export type Merge = {
  towards: 'left' | 'right' | 'up' | 'down'
  /** The script panels on that side: several for a group, none for an added panel. */
  panels: number[]
  edit: Edit
}

export type PanelTools = {
  /** How the panel's group is laid out. */
  group: 'rows' | 'cols'
  /** Split in two, side by side and stacked. */
  cols: Edit | null
  rows: Edit | null
  /** Merged with what is before or after it in its group. */
  before: Merge | null
  after: Merge | null
  /** Deleted: only a panel the user added. */
  remove: Edit | null
}

export const NO_TOOLS: PanelTools = {
  group: 'cols',
  cols: null,
  rows: null,
  before: null,
  after: null,
  remove: null,
}

const leaves = (tree: LayoutTree): number =>
  tree.kind === 'leaf' ? 1 : tree.children.reduce((n, c) => n + leaves(c), 0)

export function panelTools(
  tree: LayoutTree,
  leaf: number,
  inner: Rect,
  gutter: number,
): PanelTools {
  const box = leafBoxes(tree, inner, gutter)[leaf]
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

  return {
    group: parent?.kind === 'split' ? parent.dir : 'cols',
    cols: edit(splitLeaf(tree, path, 'cols', inner, gutter), leaf),
    rows: edit(splitLeaf(tree, path, 'rows', inner, gutter), leaf),
    before: merge(-1),
    after: merge(1),
    remove: edit(deleteLeaf(tree, path, inner, gutter), Math.max(0, leaf - 1)),
  }
}
