// Reloading a script without losing the layout work. Pages are matched by number: a page whose
// panels are the same keeps its layout (marked when its text changed); a page whose panel count
// changed gets the user's layout adapted and is marked to review; new pages get a proposal;
// removed pages are reported. Marks stay until the user marks the page as reviewed, across
// several reloads.

import { normalizeTree } from './edit.ts'
import { fnv1a64 } from './fingerprint.ts'
import type { Chapter, Page } from './script.ts'
import { isValidTree, type LayoutTree } from './tree.ts'

/** What a page's content is, for comparing: panels, notes, balloons, not emphasis or headings. */
export function pageSignature(page: Page): string {
  return JSON.stringify([
    page.panels.length,
    page.double,
    page.notes,
    page.panels.map((p) => [
      p.description,
      p.balloons.map((b) => [b.type, b.speaker, b.off, b.text]),
    ]),
  ])
}

/**
 * The fingerprint the archive recognizes a script by: of the script as parsed, so a DOCX saved
 * again without changes keeps it (docs/design.md, "The archive").
 */
export function chapterFingerprint(chapter: Chapter): string {
  return fnv1a64(
    JSON.stringify([
      chapter.title,
      chapter.author,
      chapter.pages.map((p) => [p.number, p.number2, pageSignature(p)]),
    ]),
  )
}

/** Page numbers by what happened to them between two versions of a chapter. */
export type ChapterDiff = {
  same: number[]
  /** Same panels, different text. */
  text: number[]
  /** A different panel count, or a single page that became double or the other way round. */
  panels: number[]
  added: number[]
  removed: number[]
}

export function diffChapters(before: Chapter, after: Chapter): ChapterDiff {
  const old = new Map(before.pages.map((p) => [p.number, p]))
  const diff: ChapterDiff = { same: [], text: [], panels: [], added: [], removed: [] }
  for (const page of after.pages) {
    const was = old.get(page.number)
    if (!was) {
      diff.added.push(page.number)
      continue
    }
    old.delete(page.number)
    if (was.panels.length !== page.panels.length || was.double !== page.double)
      diff.panels.push(page.number)
    else if (pageSignature(was) !== pageSignature(page)) diff.text.push(page.number)
    else diff.same.push(page.number)
  }
  diff.removed = [...old.keys()]
  return diff
}

/**
 * The user's layout adapted to a new panel count: panels beyond the new count are taken out
 * (with their frames, unless other panels share them), new panels are added each below the one
 * before. Panels the user added stay. `null` when nothing sensible is left.
 */
export function adaptTree(tree: LayoutTree, before: number, after: number): LayoutTree | null {
  let t: LayoutTree = structuredClone(tree)
  if (after < before) {
    // Keeps what is left of a node; `false` when the node is gone
    const strip = (node: LayoutTree): boolean => {
      if (node.kind === 'leaf') {
        const had = node.ids.length > 0
        node.ids = node.ids.filter((i) => i <= after)
        return !had || node.ids.length > 0
      }
      const keep = node.children.map(strip)
      node.ratios = node.ratios.filter((_, i) => keep[i])
      node.children = node.children.filter((_, i) => keep[i])
      return node.children.length > 0
    }
    if (!strip(t)) return null
    const rescale = (node: LayoutTree) => {
      if (node.kind === 'leaf') return
      node.children.forEach(rescale)
      const total = node.ratios.reduce((a, b) => a + b, 0)
      node.ratios = node.ratios.map((r) => r / total)
    }
    rescale(t)
    t = normalizeTree(t)
  } else if (after > before) {
    for (let id = before + 1; id <= after; id++) {
      const below = (leaf: LayoutTree): LayoutTree => ({
        kind: 'split',
        dir: 'rows',
        children: [leaf, { kind: 'leaf', ids: [id] }],
        ratios: [0.5, 0.5],
      })
      let done = false
      const visit = (node: LayoutTree) => {
        if (done || node.kind === 'leaf') return
        node.children.forEach((child, i) => {
          if (done) return
          if (child.kind === 'leaf' && child.ids.includes(id - 1)) {
            node.children[i] = below(child)
            done = true
          } else visit(child)
        })
      }
      visit(t)
      if (!done) {
        if (t.kind === 'leaf' && t.ids.includes(id - 1)) t = below(t)
        else return null
      }
      t = normalizeTree(t)
    }
  }
  return isValidTree(t, after) ? t : null
}

/** Why a page needs a look after a reload. */
export type ReviewReason =
  | { kind: 'new-page' }
  /** The panel count changed; `adapted` when the user's layout was adapted, else a new proposal. */
  | { kind: 'panel-count'; from: number; to: number; adapted: boolean }
  /** The page became double, or single; the user's layout, if any, is kept as it was. */
  | { kind: 'double'; double: boolean }

/** The layout work on one page: what is saved with the storyboard. */
export type PageWork = {
  /** The user's layout; `null` while the page shows an automatic proposal. */
  layout: LayoutTree | null
  /** The page's own margin and gutter, mm; `null` for the ones in the settings. */
  margin: number | null
  gutter: number | null
  /** Which automatic proposal is shown when there is no user layout. */
  proposal: number
  /** Marked "text changed" until reviewed. */
  textChanged: boolean
  /** Marked "to review" until reviewed. */
  review: ReviewReason | null
}

export const NEW_WORK: PageWork = {
  layout: null,
  margin: null,
  gutter: null,
  proposal: 0,
  textChanged: false,
  review: null,
}

export type Reload = {
  /** The work on the new chapter's pages, by page number. */
  work: Map<number, PageWork>
  diff: ChapterDiff
  /** Removed pages that had a layout of the user's: reported, since that work is set aside. */
  setAside: number[]
}

/** The work carried over to a new version of a chapter. */
export function reloadWork(
  before: Chapter,
  oldWork: Map<number, PageWork>,
  after: Chapter,
): Reload {
  const diff = diffChapters(before, after)
  const old = new Map(before.pages.map((p) => [p.number, p]))
  const work = new Map<number, PageWork>()

  for (const page of after.pages) {
    const was = old.get(page.number)
    if (!was) {
      work.set(page.number, { ...NEW_WORK, review: { kind: 'new-page' } })
      continue
    }
    const w = oldWork.get(page.number) ?? NEW_WORK
    const from = was.panels.length
    const to = page.panels.length
    if (from === to && was.double === page.double) {
      work.set(page.number, {
        ...w,
        textChanged: w.textChanged || pageSignature(was) !== pageSignature(page),
      })
    } else if (from === to) {
      work.set(page.number, { ...w, review: { kind: 'double', double: page.double } })
    } else {
      const layout = w.layout && adaptTree(w.layout, from, to)
      work.set(page.number, {
        ...w,
        layout: layout ?? null,
        proposal: 0,
        review: { kind: 'panel-count', from, to, adapted: !!layout },
      })
    }
  }
  const setAside = diff.removed.filter((n) => oldWork.get(n)?.layout)
  return { work, diff, setAside }
}

/** "Mark as reviewed": clears a page's marks. */
export function markReviewed(work: PageWork): PageWork {
  return { ...work, textChanged: false, review: null }
}
