// The user's work on a page while the app is open: the layout they made or the proposal they
// chose, the page's own margin and gutter, and what undo and redo go through. Every function gives a new state, or the same one
// when nothing changes.

import { judgeHints, pageFrame, type HintResult } from './layout.ts'
import type { OpenScript } from './load.ts'
import { NEW_WORK, type PageWork } from './reload.ts'
import type { LayoutTree, Rect } from './tree.ts'

/** What undo goes through: the layout (`null` is the automatic proposal) and the page's own frame. */
export type PageEdits = Pick<PageWork, 'layout' | 'margin' | 'gutter'>

export type PageState = {
  work: PageWork
  /** The page before each change, the latest last. */
  undo: PageEdits[]
  redo: PageEdits[]
}

export const NEW_STATE: PageState = { work: NEW_WORK, undo: [], redo: [] }

/** How many changes can be undone on a page. */
export const HISTORY = 100

const edits = ({ layout, margin, gutter }: PageWork): PageEdits => ({ layout, margin, gutter })

const change = (state: PageState, to: Partial<PageEdits>): PageState => ({
  work: { ...state.work, ...to },
  undo: [...state.undo, edits(state.work)].slice(-HISTORY),
  redo: [],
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
  return change(state, { layout })
}

/**
 * Gives the page a margin or a gutter of its own, or the settings' back (`null`). Its layout stays:
 * a page that shows a proposal still does.
 */
export function setFrame(
  state: PageState,
  frame: Partial<Pick<PageEdits, 'margin' | 'gutter'>>,
): PageState {
  const { margin, gutter } = { ...state.work, ...frame }
  if (margin === state.work.margin && gutter === state.work.gutter) return state
  return change(state, { margin, gutter })
}

export function undo(state: PageState): PageState {
  if (!state.undo.length) return state
  return {
    work: { ...state.work, ...state.undo[state.undo.length - 1] },
    undo: state.undo.slice(0, -1),
    redo: [...state.redo, edits(state.work)],
  }
}

export function redo(state: PageState): PageState {
  if (!state.redo.length) return state
  return {
    work: { ...state.work, ...state.redo[state.redo.length - 1] },
    undo: [...state.undo, edits(state.work)],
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
  const margin = work.margin ?? script.options.margin
  const gutter = work.gutter ?? script.options.gutter
  const own = margin !== script.options.margin || gutter !== script.options.gutter
  const { inner } = own
    ? pageFrame(script.chapter.pages[index], { ...script.options, margin })
    : page
  const tree = work.layout ?? proposal.tree
  return {
    tree,
    inner,
    margin,
    gutter,
    // The proposal's own judgement holds only in the frame it was made for
    hints:
      work.layout || own
        ? judgeHints(script.chapter.pages[index], tree, inner, gutter)
        : proposal.hints,
    edited: !!work.layout,
  }
}
