// The user's work on a page while the app is open: the layout they made or the proposal they
// chose, and what undo and redo go through. Every function gives a new state, or the same one
// when nothing changes.

import { judgeHints, type HintResult } from './layout.ts'
import type { OpenScript } from './load.ts'
import { NEW_WORK, type PageWork } from './reload.ts'
import type { LayoutTree, Rect } from './tree.ts'

export type PageState = {
  work: PageWork
  /** The layouts before each change, the latest last; `null` is the automatic proposal. */
  undo: (LayoutTree | null)[]
  redo: (LayoutTree | null)[]
}

export const NEW_STATE: PageState = { work: NEW_WORK, undo: [], redo: [] }

/** How many changes can be undone on a page. */
export const HISTORY = 100

const withLayout = (state: PageState, layout: LayoutTree | null): PageWork => ({
  ...state.work,
  layout,
})

const same = (a: LayoutTree | null, b: LayoutTree | null): boolean => {
  if (a === b) return true
  if (!a || !b) return false
  if (a.kind === 'leaf') return b.kind === 'leaf' && String(a.ids) === String(b.ids)
  if (b.kind === 'leaf') return false
  return (
    a.dir === b.dir &&
    a.children.length === b.children.length &&
    a.ratios.every((r, i) => Math.abs(r - b.ratios[i]) < 1e-9) &&
    a.children.every((c, i) => same(c, b.children[i]))
  )
}

/**
 * Gives the page a layout of the user's, or the automatic proposal back (`null`). `shown` is the
 * layout on the page now: a change that leaves it as it is doesn't make the page the user's.
 */
export function setLayout(
  state: PageState,
  layout: LayoutTree | null,
  shown: LayoutTree | null,
): PageState {
  if (layout ? same(layout, shown) : !state.work.layout) return state
  return {
    work: withLayout(state, layout),
    undo: [...state.undo, state.work.layout].slice(-HISTORY),
    redo: [],
  }
}

export function undo(state: PageState): PageState {
  if (!state.undo.length) return state
  return {
    work: withLayout(state, state.undo[state.undo.length - 1]),
    undo: state.undo.slice(0, -1),
    redo: [...state.redo, state.work.layout],
  }
}

export function redo(state: PageState): PageState {
  if (!state.redo.length) return state
  return {
    work: withLayout(state, state.redo[state.redo.length - 1]),
    undo: [...state.undo, state.work.layout],
    redo: state.redo.slice(0, -1),
  }
}

/** Shows another automatic proposal. Not on a page with a layout of the user's. */
export function chooseProposal(state: PageState, proposal: number): PageState {
  if (state.work.layout || proposal === state.work.proposal) return state
  return { ...state, work: { ...state.work, proposal }, redo: [] }
}

/** The layout a page shows. */
export type ShownLayout = {
  tree: LayoutTree
  inner: Rect
  margin: number
  gutter: number
  hints: HintResult[]
  /** Made by the user, not proposed. */
  edited: boolean
}

/** The user's layout, or the chosen proposal; `null` for a page without panels. */
export function shownLayout(
  script: OpenScript,
  index: number,
  work: PageWork = NEW_WORK,
): ShownLayout | null {
  const page = script.proposals[index]
  const proposal = page?.proposals[work.proposal] ?? page?.proposals[0]
  if (!page || !proposal) return null
  const { margin, gutter } = script.options
  const frame = { inner: page.inner, margin, gutter }
  if (!work.layout) return { ...frame, tree: proposal.tree, hints: proposal.hints, edited: false }
  return {
    ...frame,
    tree: work.layout,
    hints: judgeHints(script.chapter.pages[index], work.layout, page.inner, gutter),
    edited: true,
  }
}
