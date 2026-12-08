// What each paragraph of a script is, in the author's Comics format: a page heading, a panel, a
// balloon, other text. The Word style decides where it can (Heading 1, Comics Dialogue); the
// text decides the rest (`PAGINA 3`, `Pannello 2:`, `MARA:`). This is the one module that knows
// the format, so another one could be added beside it without touching the parser.

import type { DocxBlock, DocxRun } from './docx.ts'
import type { Balloon, BalloonType, Shot } from './script.ts'

export type Heading = { number: number; number2: number | null; declaredPanels: number | null }

export type Line =
  | { kind: 'empty' }
  | { kind: 'table' }
  /** A paragraph in the heading style; `heading` is `null` when it isn't a page heading. */
  | { kind: 'heading'; text: string; heading: Heading | null }
  | { kind: 'panel'; number: number; description: string }
  | { kind: 'balloon'; balloon: Balloon }
  /** `FINE` at the end of the chapter. */
  | { kind: 'end' }
  /** Anything else: title and author, page notes, more of a panel's description. */
  | { kind: 'text'; text: string; layout: boolean }

const NUMBER_WORDS: Record<string, number> = {
  un: 1,
  uno: 1,
  una: 1,
  due: 2,
  tre: 3,
  quattro: 4,
  cinque: 5,
  sei: 6,
  sette: 7,
  otto: 8,
  nove: 9,
  dieci: 10,
  undici: 11,
  dodici: 12,
}

const ORDINALS = [
  'primo',
  'prima',
  'secondo',
  'seconda',
  'terzo',
  'terza',
  'quarto',
  'quarta',
  'quinto',
  'quinta',
  'sesto',
  'sesta',
  'settimo',
  'settima',
  'ottavo',
  'ottava',
  'nono',
  'nona',
  'decimo',
  'decima',
  'ultimo',
  'ultima',
]

// `PAGINA 3`, `PAGINA 18 & 19`, `PAGINA 12 – 13`, `PAGINA 3 (quattro pannelli)`
const HEADING = /^\s*PAGIN[AE]\s+(\d+)\s*(?:(?:&|\+|–|—|-)\s*(\d+))?\s*(?:\(\s*([^)]*)\))?/i
const HEADING_ALONE = new RegExp(HEADING.source + /\s*$/.source, 'i')
const DECLARED = new RegExp(`^(${Object.keys(NUMBER_WORDS).join('|')}|\\d+)\\s+pannell`, 'i')
// `Pannello 2:`, also with a full stop, bracket or dash, or the colon left out
const PANEL = /^\s*P?annello\s*(\d+)\s*[:：.)\-–]?\s*/i
const END = /^\s*FINE\.?\s*$/

const LAYOUT_NOTE = [
  /^(DOPPIA )?SPLASH PAGE\.?$/,
  new RegExp(`^(?:il|i|lo|la|le|gli)\\s+(?:primi|ultimi|${ORDINALS.join('|')})\\b.*pannell`, 'i'),
  /^(?:\w+\s+)?pannelli\s+(?:orizzontali|verticali)/i,
]

// The shots, longest first so PRIMISSIMO PIANO isn't read as PRIMO PIANO
const SHOT =
  /\b(PRIMISSIMO PIANO|PRIMO PIANO|CAMPO LUNGHISSIMO|CAMPO LUNGO|CAMPO MEDIO|TOTALE|PARTICOLARE|DALL['’]ALTO|DAL BASSO|CONTROCAMPO)\b/

/**
 * The shot of a panel: the first shot name in capitals in its description, or a description
 * starting with "Transizione". `null` when there is none.
 */
export function detectShot(description: string): Shot | null {
  const m = SHOT.exec(description)
  if (m) return m[1].replace('’', "'") as Shot
  return /^\s*Transizione\b/.test(description) ? 'TRANSIZIONE' : null
}

/** A page heading's numbers, or `null` when the text isn't one. */
export function parseHeading(text: string): Heading | null {
  const m = HEADING.exec(text)
  if (!m) return null
  let declaredPanels: number | null = null
  const count = m[3] && DECLARED.exec(m[3].trim())
  if (count) declaredPanels = NUMBER_WORDS[count[1].toLowerCase()] ?? parseInt(count[1], 10)
  return { number: +m[1], number2: m[2] ? +m[2] : null, declaredPanels }
}

/**
 * Whether a paragraph after a panel is about the page's layout (`Il terzo pannello è il più
 * grande.`, `Pannelli orizzontali.`) rather than more of the panel's description.
 */
export function isLayoutNote(text: string): boolean {
  const s = text.trim()
  return LAYOUT_NOTE.some((re) => re.test(s))
}

/** The runs from a character offset of their joined text onwards. */
function runsFrom(runs: DocxRun[], from: number): DocxRun[] {
  const out: DocxRun[] = []
  let pos = 0
  for (const r of runs) {
    const end = pos + r.text.length
    if (end > from) out.push({ ...r, text: r.text.slice(Math.max(0, from - pos)) })
    pos = end
  }
  return out
}

/** The runs without spaces and tabs at the start of the first and the end of the last. */
function trimRuns(runs: DocxRun[]): DocxRun[] {
  const out = runs.map((r) => ({ ...r }))
  while (out.length && out[0].text.trimStart() === '') out.shift()
  while (out.length && out[out.length - 1].text.trimEnd() === '') out.pop()
  if (!out.length) return out
  out[0].text = out[0].text.trimStart()
  out[out.length - 1].text = out[out.length - 1].text.trimEnd()
  return out
}

const textOf = (runs: DocxRun[]) => runs.map((r) => r.text).join('')

/** A paragraph in the Comics Dialogue style: `LABEL (modifiers):` then the text. */
export function parseBalloon(runs: DocxRun[]): Balloon {
  const text = textOf(runs)
  const colon = text.indexOf(':')
  // A colon far into the line is part of the text, not the end of a label
  if (colon < 0 || colon > 40) {
    const trimmed = trimRuns(runs)
    return {
      type: 'dialogue',
      speaker: '',
      modifiers: [],
      off: false,
      unlabeled: true,
      runs: trimmed,
      text: textOf(trimmed),
    }
  }
  const label = text.slice(0, colon)
  const modifiers = [...label.matchAll(/\(([^)]*)\)/g)].map((m) => m[1].trim().toLowerCase())
  const speaker = label
    .replace(/\([^)]*\)/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toUpperCase()
  let type: BalloonType = 'dialogue'
  if (/^SFX\b/.test(speaker)) type = 'sfx'
  else if (/^DIDASCALIA\b/.test(speaker)) type = 'caption'
  else if (/^(NARRAZIONE|NARRATORE)\b/.test(speaker)) type = 'narration'
  else if (modifiers.some((m) => /^(pensa|pensiero)/.test(m))) type = 'thought'
  const rest = trimRuns(runsFrom(runs, colon + 1))
  return {
    type,
    speaker,
    modifiers,
    off: modifiers.includes('off'),
    unlabeled: false,
    runs: rest,
    text: textOf(rest),
  }
}

function hasStyle(block: { style: string; styleName: string }, name: string): boolean {
  const n = name.toLowerCase()
  return block.styleName.toLowerCase() === n || block.style.toLowerCase() === n.replace(/ /g, '')
}

/** What a paragraph (or table) of the script is. */
export function classify(block: DocxBlock): Line {
  if (block.kind === 'table') return { kind: 'table' }
  // No-break spaces, which Word puts before `:` and `!` in Italian text, count as spaces
  const runs = block.runs.map((r) => ({ ...r, text: r.text.replace(/\u00a0/g, ' ') }))
  const text = textOf(runs)
  if (text.trim() === '') return { kind: 'empty' }

  // Heading 1 is "Titolo 1" (id `Titolo1`) in an Italian Word, but its name stays `heading 1`
  if (hasStyle(block, 'heading 1')) return { kind: 'heading', text, heading: parseHeading(text) }
  // A page heading typed without the style
  if (HEADING_ALONE.test(text)) return { kind: 'heading', text, heading: parseHeading(text) }
  if (END.test(text)) return { kind: 'end' }
  if (hasStyle(block, 'Comics Dialogue')) return { kind: 'balloon', balloon: parseBalloon(runs) }

  const panel = PANEL.exec(text)
  if (panel) {
    return { kind: 'panel', number: +panel[1], description: text.slice(panel[0].length).trim() }
  }
  return { kind: 'text', text: text.trim(), layout: isLayoutNote(text) }
}
