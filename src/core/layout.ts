// The automatic proposal: for a page with N panels, every tree of rows and columns up to a
// sensible depth is built and scored, and the best come first. The score puts the script's
// explicit hints far above everything else, then the panels' target areas (from hints, and
// weakly from shots), then shapes that are easy to draw, then variety. The procedure is
// deterministic: the same page and options always give the same proposals.

import type { Hint } from './hints.ts'
import type { Chapter, Page, Shot } from './script.ts'
import { PAGE_SIZE, panelRects, ratiosFrom, type LayoutTree, type Rect } from './tree.ts'

export type LayoutOptions = {
  /** Page margin, mm. */
  margin: number
  /** Space between panels, mm. */
  gutter: number
  /** Whether shots weigh on panel sizes. */
  useShots: boolean
  /** Each shot's weight: each +1 gives about 25% more area, each −1 about 20% less. */
  shotWeights: Record<Shot, number>
}

/** The starting table of the design, to be tuned on real pages. */
export const DEFAULT_SHOT_WEIGHTS: Record<Shot, number> = {
  'CAMPO LUNGHISSIMO': 2,
  'CAMPO LUNGO': 1,
  TOTALE: 1,
  'CAMPO MEDIO': 0,
  'PRIMO PIANO': -1,
  'PRIMISSIMO PIANO': -1,
  PARTICOLARE: -1,
  "DALL'ALTO": 0,
  'DAL BASSO': 0,
  CONTROCAMPO: 0,
  TRANSIZIONE: 0,
}

export const DEFAULT_LAYOUT_OPTIONS: LayoutOptions = {
  margin: 10,
  gutter: 4,
  useShots: true,
  shotWeights: DEFAULT_SHOT_WEIGHTS,
}

/** How well a proposal follows a hint: 1 fully, 0 not at all, in between for some of its panels. */
export type HintResult = { hint: Hint; satisfied: number }

/** A panel made larger or smaller because of its shot. */
export type ShotInfluence = { panel: number; shot: Shot; weight: number }

export type Proposal = {
  tree: LayoutTree
  /** The structure in short: direction, then panels per cell in each band (`r:1|2.1`). */
  signature: string
  /** Lower is better. */
  score: number
  hints: HintResult[]
}

export type PageProposals = {
  /** The sheet, mm: A4, or two A4 side by side for a double page. */
  size: { w: number; h: number }
  /** The sheet inside the margins. */
  inner: Rect
  /** Best first; empty for a page without panels. "Another proposal" moves along this list. */
  proposals: Proposal[]
  /** Why panels are larger or smaller than even, apart from the hints. */
  shots: ShotInfluence[]
}

/** How many proposals are kept per page. */
const KEPT = 24

// ---- Structures ----

/** A structure: bands along `dir`, each band a row of cells across it, each cell a stack. */
type Structure = { dir: 'rows' | 'cols'; bands: number[][][] }

/** Ordered ways of writing n as a sum of parts no larger than `maxPart`. */
function* compositions(n: number, maxPart: number): Generator<number[]> {
  if (n === 0) {
    yield []
    return
  }
  for (let k = 1; k <= Math.min(n, maxPart); k++) {
    for (const rest of compositions(n - k, maxPart)) yield [k, ...rest]
  }
}

/** Every structure for `count` panels in reading order: up to 4 bands, 3 cells, 3 in a stack. */
function* structures(count: number): Generator<Structure> {
  const dirs: Structure['dir'][] = count === 1 ? ['rows'] : ['rows', 'cols']
  for (const bandSizes of compositions(count, 4)) {
    let next = 1
    const perBand = bandSizes.map((size) => {
      const first = next
      next += size
      const options: number[][][] = []
      for (const cellSizes of compositions(size, 3)) {
        // A band that is one stack is the same as several bands
        if (cellSizes.length === 1 && cellSizes[0] > 1) continue
        let id = first
        options.push(cellSizes.map((n) => Array.from({ length: n }, () => id++)))
      }
      return options
    })
    const pick: number[][][] = []
    function* product(i: number): Generator<number[][][]> {
      if (i === perBand.length) {
        yield pick.slice()
        return
      }
      for (const option of perBand[i]) {
        pick[i] = option
        yield* product(i + 1)
      }
    }
    for (const bands of product(0)) for (const dir of dirs) yield { dir, bands }
  }
}

const signatureOf = (s: Structure) =>
  s.dir[0] + ':' + s.bands.map((band) => band.map((cell) => cell.length).join('.')).join('|')

function node(dir: 'rows' | 'cols', children: LayoutTree[], ratios: number[]): LayoutTree {
  return children.length === 1 ? children[0] : { kind: 'split', dir, children, ratios }
}

/** The tree of a structure, sized from the panels' target weights. */
function buildTree(s: Structure, w: number[]): LayoutTree {
  const across = s.dir === 'rows' ? 'cols' : 'rows'
  const sum = (ids: number[]) => ids.reduce((total, i) => total + w[i], 0)
  const leaf = (id: number): LayoutTree => ({ kind: 'leaf', ids: [id] })
  const cell = (stack: number[]) =>
    stack.length === 1
      ? leaf(stack[0])
      : node(
          s.dir,
          stack.map(leaf),
          ratiosFrom(
            stack.map((i) => w[i]),
            0.2,
          ),
        )
  const band = (cells: number[][]) =>
    node(
      across,
      cells.map(cell),
      ratiosFrom(
        cells.map((stack) => sum(stack)),
        0.16,
      ),
    )
  return node(
    s.dir,
    s.bands.map(band),
    ratiosFrom(
      s.bands.map((b) => sum(b.flat())),
      0.13,
    ),
  )
}

/** How a tree places its panels, whatever their sizes: `(1/(2|3))`. */
export const arrangement = (tree: LayoutTree): string =>
  tree.kind === 'leaf'
    ? tree.ids.join('+')
    : `(${tree.children.map(arrangement).join(tree.dir === 'rows' ? '/' : '|')})`

// ---- Scoring ----

/** A hint's satisfaction in a layout, given each panel's rectangle by position. */
export function hintSatisfaction(
  hint: Hint,
  rects: (Rect | null)[],
  gutter: number,
  innerArea: number,
): number {
  const ps = hint.panels
  const area = (r: Rect) => r.w * r.h
  const at = (i: number) => rects[i] as Rect
  const n = rects.length - 1
  const pairs = (ok: (a: Rect, b: Rect) => boolean) => {
    let good = 0
    let total = 0
    for (let i = 0; i < ps.length - 1; i++) {
      total++
      if (ok(at(ps[i]), at(ps[i + 1]))) good++
    }
    return total ? good / total : 1
  }
  const share = (ok: (r: Rect) => boolean) => ps.filter((p) => ok(at(p))).length / ps.length
  switch (hint.kind) {
    case 'largest': {
      const k = ps[0]
      let max = 0
      for (let i = 1; i <= n; i++) if (i !== k) max = Math.max(max, area(at(i)))
      return area(at(k)) >= max * 0.97 ? 1 : 0
    }
    case 'small': {
      const k = ps[0]
      let sum = 0
      let count = 0
      for (let i = 1; i <= n; i++) {
        if (i !== k) {
          sum += area(at(i))
          count++
        }
      }
      return !count || area(at(k)) <= (sum / count) * 0.85 ? 1 : 0
    }
    case 'fraction':
      return share((r) => Math.abs(area(r) / innerArea - (hint.value ?? 0)) <= 0.09)
    case 'vertical':
      return share((r) => r.h >= r.w)
    case 'horizontal':
      return share((r) => r.w >= r.h)
    case 'stacked':
      return pairs((a, b) => {
        const touching = Math.abs(b.y - (a.y + a.h)) <= gutter + 0.6
        const overlap = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)
        return touching && overlap >= 0.7 * Math.min(a.w, b.w)
      })
    case 'row':
      return pairs((a, b) => {
        const touching = Math.abs(b.x - (a.x + a.w)) <= gutter + 0.6
        const overlap = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y)
        return touching && overlap >= 0.7 * Math.min(a.h, b.h)
      })
    case 'growing':
      return pairs((a, b) => area(b) >= area(a) * 0.97)
  }
}

/** The hints a layout can be judged on: one about several panels needs at least two of them. */
const usableHints = (page: Page) =>
  page.hints.filter(
    (h) =>
      h.panels.length > 0 &&
      (!['stacked', 'row', 'growing'].includes(h.kind) || h.panels.length >= 2),
  )

/** How well any layout of a page follows its hints, the user's layouts included. */
export function judgeHints(
  page: Page,
  tree: LayoutTree,
  inner: Rect,
  gutter: number,
): HintResult[] {
  const rects = panelRects(tree, inner, gutter, page.panels.length)
  return usableHints(page).map((hint) => ({
    hint,
    satisfied: hintSatisfaction(hint, rects, gutter, inner.w * inner.h),
  }))
}

/** A small, stable number in [0, 1) from a text (FNV-1a), to vary ties from page to page. */
function jitter(text: string): number {
  let h = 2166136261
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return ((h >>> 0) % 1000) / 1000
}

/** Each panel's target weight (index 0 unused), and which shots changed one. */
function targetWeights(page: Page, hints: Hint[], options: LayoutOptions) {
  const count = page.panels.length
  const w = Array.from({ length: count + 1 }, () => 1)
  w[0] = 0
  const explicit = new Set<number>()
  const total = () => w.reduce((a, b) => a + b, 0)
  const of = (kind: Hint['kind']) => hints.filter((h) => h.kind === kind)

  for (const h of of('growing')) {
    h.panels.forEach((p, j) => {
      w[p] = 1 + 0.45 * j
      explicit.add(p)
    })
  }
  for (const h of of('small')) {
    for (const p of h.panels) {
      w[p] = 0.55
      explicit.add(p)
    }
  }
  for (const h of of('largest')) {
    for (const p of h.panels) {
      w[p] = 2.2
      explicit.add(p)
    }
  }
  for (const h of of('fraction')) {
    for (const p of h.panels) {
      const others = total() - w[p]
      const f = Math.min(h.value ?? 0, 0.92)
      w[p] = Math.max(0.2, (f / (1 - f)) * others)
      explicit.add(p)
    }
  }

  const shots: ShotInfluence[] = []
  if (options.useShots) {
    page.panels.forEach((panel, i) => {
      const p = i + 1
      if (explicit.has(p) || !panel.shot) return
      const weight = options.shotWeights[panel.shot] ?? 0
      if (weight) {
        w[p] *= Math.pow(1.25, weight)
        shots.push({ panel: p, shot: panel.shot, weight })
      }
    })
  }
  return { w, shots }
}

function score(
  s: Structure,
  w: number[],
  inner: Rect,
  gutter: number,
  hints: Hint[],
  previousSignature: string | null,
  key: string,
): Proposal {
  const count = w.length - 1
  const tree = buildTree(s, w)
  const rects = panelRects(tree, inner, gutter, count) as Rect[]
  let weightSum = 0
  let areaSum = 0
  for (let i = 1; i <= count; i++) {
    weightSum += w[i]
    areaSum += rects[i].w * rects[i].h
  }
  // Distance from the target areas, odd shapes, panels too thin to draw in
  let error = 0
  let aspect = 0
  let thin = 0
  for (let i = 1; i <= count; i++) {
    const r = rects[i]
    const target = w[i] / weightSum
    error += Math.abs((r.w * r.h) / areaSum - target) / target
    const a = Math.max(r.w / r.h, r.h / r.w)
    aspect += Math.max(0, a - 2.6) * 0.7 + (a > 4.5 ? 2 : 0)
    if (Math.min(r.w, r.h) < 25) thin += 2
  }
  error /= count

  const innerArea = inner.w * inner.h
  const results = hints.map((hint) => ({
    hint,
    satisfied: hintSatisfaction(hint, rects, gutter, innerArea),
  }))
  let missed = 0
  for (const x of results) missed += (1 - x.satisfied) * 6

  // Structures that are harder to read: crowded bands, stacks that break the reading line
  let complexity = 0
  s.bands.forEach((cells, b) => {
    complexity += Math.max(0, cells.length - 3) * 0.6
    cells.forEach((stack, c) => {
      if (stack.length > 1) {
        complexity += 0.25
        if (s.dir === 'rows' && c < cells.length - 1) complexity += 0.3
      }
    })
    if (s.dir === 'cols' && cells.length > 1 && b < s.bands.length - 1) complexity += 3
  })
  complexity += Math.max(0, s.bands.length - 4) * 0.5

  const signature = signatureOf(s)
  const total =
    error * 3 +
    aspect +
    thin +
    missed +
    complexity +
    (signature === previousSignature ? 1.2 : 0) +
    jitter(key + signature) * 0.8
  return { tree, signature, score: total, hints: results }
}

// ---- Proposals ----

/** The sheet of a page and its area inside the margins. */
export function pageFrame(
  page: Page,
  options: LayoutOptions,
): Pick<PageProposals, 'size' | 'inner'> {
  const size = { w: page.double ? PAGE_SIZE.w * 2 : PAGE_SIZE.w, h: PAGE_SIZE.h }
  const m = options.margin
  return { size, inner: { x: m, y: m, w: size.w - 2 * m, h: size.h - 2 * m } }
}

/**
 * The proposals for a page, best first. `seed` (the chapter's file name, say) and the page number
 * vary ties between pages; `previousSignature`, the structure chosen for the page before, is
 * discouraged a little so consecutive pages don't all look alike.
 */
export function proposeLayouts(
  page: Page,
  options: LayoutOptions = DEFAULT_LAYOUT_OPTIONS,
  context: { seed: string; previousSignature: string | null } = {
    seed: '',
    previousSignature: null,
  },
): PageProposals {
  const frame = pageFrame(page, options)
  const count = page.panels.length
  if (count === 0) return { ...frame, proposals: [], shots: [] }

  const hints = usableHints(page)
  const { w, shots } = targetWeights(page, hints, options)
  const key = context.seed + page.number
  const all: Proposal[] = []
  for (const s of structures(count)) {
    all.push(score(s, w, frame.inner, options.gutter, hints, context.previousSignature, key))
  }
  all.sort((a, b) => a.score - b.score)
  // Two structures can be one arrangement (a single row of two cells is two columns): the better
  // one stays, so every other proposal looks different
  const seen = new Set<string>()
  const distinct = all.filter(({ tree }) => {
    const key = arrangement(tree)
    return !seen.has(key) && seen.add(key)
  })
  return { ...frame, proposals: distinct.slice(0, KEPT), shots }
}

/** The proposals for every page, each page's first proposal discouraging the same on the next. */
export function proposeChapter(
  chapter: Chapter,
  options: LayoutOptions = DEFAULT_LAYOUT_OPTIONS,
  seed = chapter.title,
): PageProposals[] {
  let previousSignature: string | null = null
  return chapter.pages.map((page) => {
    const result = proposeLayouts(page, options, { seed, previousSignature })
    previousSignature = result.proposals[0]?.signature ?? null
    return result
  })
}
