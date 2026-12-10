// A storyboard's file: which script it is about and the user's work on its pages. The script
// itself is not in it. What is read is checked piece by piece, and no layout is ever dropped: one
// that doesn't hold its page's panels any more is set aside in the file, and comes back if the
// page has those panels again.

import { arrangement } from './layout.ts'
import type { OpenScript } from './load.ts'
import { NEW_WORK, type PageWork } from './reload.ts'
import { GUTTER, inRange, MARGIN } from './settings.ts'
import { isValidTree, type LayoutTree } from './tree.ts'
import { NEW_STATE, type PageState } from './work.ts'

/**
 * The format written. A file with a higher one comes from a newer version: refused, left alone.
 * 2 adds a page's own margin and gutter: in a file of format 1 no page has them.
 */
export const FORMAT = 2

/** A page's own margin and gutter, mm; `null` for the ones in the settings. */
type Frame = Pick<PageWork, 'margin' | 'gutter'>

/** A layout that holds `panels` script panels, kept for the page with this number. */
export type SetAside = { number: number; panels: number; layout: LayoutTree } & Frame

export type SavedPage = Frame & {
  number: number
  /** How many panels the script had on the page. */
  panels: number
  /** The user's layout. */
  layout: LayoutTree | null
  /**
   * The proposal chosen, by its arrangement: its place in the list changes with the settings, the
   * file's name and the app's version. `null` for the first.
   */
  proposal: string | null
}

export type SavedStoryboard = {
  format: typeof FORMAT
  /** Where the script is. */
  address: string
  name: string
  title: string
  /** The script as parsed (`chapterFingerprint`), to know it again when it is moved. */
  fingerprint: string
  /** What its proposals vary on (`OpenScript.seed`). */
  seed: string
  /** When it was written, ISO 8601. */
  saved: string
  /** Every page, in the script's order. */
  pages: SavedPage[]
  setAside: SetAside[]
}

// ---- Writing ----

/** Which script a storyboard is of. */
export type Identity = Pick<SavedStoryboard, 'address' | 'name' | 'fingerprint'>

/** The file's text but for its date, so the same work always gives the same text. */
export const undated = (storyboard: SavedStoryboard): string =>
  JSON.stringify({ ...storyboard, saved: undefined })

export const dated = (text: string, now: Date): string =>
  JSON.stringify({ ...JSON.parse(text), saved: now.toISOString() })

/** The storyboard's file, undated. */
export function writeSaved(
  script: OpenScript,
  { address, name, fingerprint }: Identity,
  work: PageWork[],
  setAside: SetAside[],
): string {
  return undated({
    format: FORMAT,
    address,
    name,
    title: script.chapter.title,
    fingerprint,
    seed: script.seed,
    pages: script.chapter.pages.map((page, i) => {
      const { layout, proposal, margin, gutter } = work[i] ?? NEW_WORK
      const chosen = proposal ? script.proposals[i]?.proposals[proposal] : undefined
      return {
        number: page.number,
        panels: page.panels.length,
        proposal: chosen ? arrangement(chosen.tree) : null,
        margin,
        gutter,
        layout,
      }
    }),
    setAside,
    saved: '',
  })
}

// ---- Reading ----

export type ReadSaved =
  | { kind: 'ok'; storyboard: SavedStoryboard }
  /** Written by a newer version; `address` when it can be told. */
  | { kind: 'newer'; address: string | null }
  | { kind: 'damaged' }

type Json = Record<string, unknown>
const isObject = (v: unknown): v is Json => typeof v === 'object' && v !== null && !Array.isArray(v)
const isCount = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 0

/** A tree with the right shape; whether it holds the right panels is `isValidTree`'s to say. */
function readTree(v: unknown, depth = 0): LayoutTree | null {
  if (!isObject(v) || depth > 50) return null
  if (v.kind === 'leaf')
    return Array.isArray(v.ids) && v.ids.every(isCount) ? { kind: 'leaf', ids: v.ids } : null
  const { kind, dir, children, ratios } = v
  if (kind !== 'split' || (dir !== 'rows' && dir !== 'cols')) return null
  if (!Array.isArray(children) || !Array.isArray(ratios)) return null
  if (!ratios.every((r) => typeof r === 'number')) return null
  const read = children.map((c) => readTree(c, depth + 1))
  return read.every((c) => c !== null) ? { kind, dir, children: read, ratios } : null
}

/** A frame as written, or none where the format had none; `undefined` when it is not one. */
function readFrame({ margin = null, gutter = null }: Json): Frame | undefined {
  const m = margin === null ? null : inRange(margin, MARGIN)
  const g = gutter === null ? null : inRange(gutter, GUTTER)
  if ((m === null) !== (margin === null) || (g === null) !== (gutter === null)) return undefined
  return { margin: m, gutter: g }
}

/** A layout with its page, if it holds the panels it says. */
function readLayout(v: Json): SetAside | null {
  const layout = readTree(v.layout)
  const frame = readFrame(v)
  if (!layout || !frame || !isCount(v.number) || !isCount(v.panels)) return null
  return isValidTree(layout, v.panels)
    ? { number: v.number, panels: v.panels, ...frame, layout }
    : null
}

function readPage(v: unknown): SavedPage | null {
  if (!isObject(v) || !isCount(v.number) || !isCount(v.panels)) return null
  if (v.proposal !== null && typeof v.proposal !== 'string') return null
  const frame = readFrame(v)
  if (!frame) return null
  const page = { number: v.number, panels: v.panels, proposal: v.proposal, ...frame }
  if (v.layout === null) return { ...page, layout: null }
  const read = readLayout(v)
  return read && { ...page, layout: read.layout }
}

/**
 * A file's storyboard. One wrong piece makes the whole file damaged: read in part, the next save
 * would write the rest away.
 */
export function readSaved(text: string | null): ReadSaved {
  let v: unknown
  try {
    v = JSON.parse(text ?? '')
  } catch {
    return { kind: 'damaged' }
  }
  if (!isObject(v) || !isCount(v.format) || v.format < 1) return { kind: 'damaged' }
  if (v.format > FORMAT)
    return { kind: 'newer', address: typeof v.address === 'string' ? v.address : null }
  const { address, name, title, fingerprint, seed, saved } = v
  if (
    typeof address !== 'string' ||
    typeof name !== 'string' ||
    typeof title !== 'string' ||
    typeof fingerprint !== 'string' ||
    typeof seed !== 'string' ||
    typeof saved !== 'string' ||
    !Array.isArray(v.pages) ||
    !Array.isArray(v.setAside)
  )
    return { kind: 'damaged' }
  const pages = v.pages.map(readPage)
  const setAside = v.setAside.map((x) => (isObject(x) ? readLayout(x) : null))
  if (!pages.every((p) => p !== null) || !setAside.every((x) => x !== null))
    return { kind: 'damaged' }
  return {
    kind: 'ok',
    storyboard: { format: FORMAT, address, name, title, fingerprint, seed, pages, setAside, saved },
  }
}

// ---- Finding a script's file ----

/** Windows paths are the same whatever their case and slashes. */
function sameAddress(a: string, b: string): boolean {
  const key = (s: string) => (/^([a-z]:|\\\\)/i.test(s) ? s.replaceAll('\\', '/').toLowerCase() : s)
  return key(a) === key(b)
}

export type SavedFile = { id: string; text: string | null }
export type Found = { id: string; storyboard: SavedStoryboard }

export type Match = {
  /** The storyboard of the script at this address. */
  here: Found | null
  /** The latest storyboard of the same script at another address. */
  elsewhere: Found | null
  /** This address's storyboard was written by a newer version. */
  newer: boolean
  /** Some file can't be read, so it can't be told whose it is. */
  damaged: boolean
}

/** Looks a script up among the saved storyboards: its address first, then its fingerprint. */
export function matchSaved(files: SavedFile[], address: string, fingerprint: string): Match {
  const match: Match = { here: null, elsewhere: null, newer: false, damaged: false }
  const found: Found[] = []
  for (const { id, text } of files) {
    const read = readSaved(text)
    if (read.kind === 'ok') found.push({ id, storyboard: read.storyboard })
    else if (read.kind === 'damaged') match.damaged = true
    else if (read.address && sameAddress(read.address, address)) match.newer = true
  }
  found.sort((a, b) => (a.storyboard.saved < b.storyboard.saved ? 1 : -1))
  match.here = found.find((f) => sameAddress(f.storyboard.address, address)) ?? null
  if (!match.here)
    match.elsewhere = found.find((f) => f.storyboard.fingerprint === fingerprint) ?? null
  return match
}

// ---- Putting the work back ----

export type Restored = {
  pages: PageState[]
  setAside: SetAside[]
  /** Page numbers whose layout was set aside just now, and those whose layout came back. */
  put: number[]
  back: number[]
}

/**
 * The saved work on the script as it is now, proposed with the storyboard's seed. Pages are matched
 * by number.
 */
export function restoreWork(script: OpenScript, storyboard: SavedStoryboard): Restored {
  const left = [...storyboard.pages]
  const take = (number: number) => {
    const i = left.findIndex((p) => p.number === number)
    return i < 0 ? null : left.splice(i, 1)[0]
  }
  const aside = [...storyboard.setAside]
  const put: number[] = []
  const back: number[] = []
  const putAside = (p: SavedPage) => {
    if (!p.layout) return
    const { number, panels, margin, gutter, layout } = p
    aside.push({ number, panels, margin, gutter, layout })
    put.push(p.number)
  }

  const pages = script.chapter.pages.map((page, i): PageState => {
    const count = page.panels.length
    const saved = take(page.number)
    const proposals = script.proposals[i]?.proposals ?? []
    const proposal = saved?.proposal
      ? Math.max(
          0,
          proposals.findIndex((p) => arrangement(p.tree) === saved.proposal),
        )
      : 0
    let layout = saved?.layout ?? null
    // The page's own frame doesn't depend on its panels: it stays
    let { margin, gutter }: Frame = saved ?? NEW_WORK
    if (saved && layout && saved.panels !== count) {
      putAside(saved)
      layout = null
    }
    // Only for a page whose panels changed since: otherwise the user chose to do without
    if (!layout && saved?.panels !== count) {
      const k = aside.findLastIndex((x) => x.number === page.number && x.panels === count)
      if (k >= 0) {
        const kept = aside.splice(k, 1)[0]
        layout = kept.layout
        if (!saved) ({ margin, gutter } = kept)
        back.push(page.number)
      }
    }
    return { ...NEW_STATE, work: { ...NEW_WORK, layout, margin, gutter, proposal } }
  })
  // Pages no longer in the script
  left.forEach(putAside)
  return { pages, setAside: aside, put, back }
}
