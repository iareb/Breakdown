// Layout hints: the sentences in a script that say how a page or a panel should look ("Il primo
// pannello è il più grande", "occupa 2/3 della pagina"). The vocabulary is small and repetitive,
// so it is recognized by rules, kept below as data. A sentence has a subject (which panels) and
// one or more predicates (what about them); a sentence without a subject takes the previous one's,
// as in "Il primo pannello è il più grande; è orizzontale".

export type HintKind =
  'largest' | 'small' | 'fraction' | 'horizontal' | 'vertical' | 'stacked' | 'row' | 'growing'

export type Hint = {
  kind: HintKind
  /** The panels it is about, by position on the page (1 is the first), in order. */
  panels: number[]
  /** For `fraction`: the share of the page, between 0 and 1. */
  value: number | null
  /** The sentence as written. */
  sentence: string
  /** Where the sentence is: a page note (`null`), or the description of the panel at this position. */
  panel: number | null
}

/** A page's hints, and the note sentences that say nothing the vocabulary knows. */
export type PageHints = { hints: Hint[]; unrecognized: string[] }

// ---- Vocabulary ----

const NUMBERS: Record<string, number> = {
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
}

/** Ordinals; `-1` is the last panel. */
const ORDINALS: Record<string, number> = {
  primo: 1,
  prima: 1,
  secondo: 2,
  seconda: 2,
  terzo: 3,
  terza: 3,
  quarto: 4,
  quarta: 4,
  quinto: 5,
  quinta: 5,
  sesto: 6,
  sesta: 6,
  settimo: 7,
  settima: 7,
  ottavo: 8,
  ottava: 8,
  nono: 9,
  nona: 9,
  decimo: 10,
  decima: 10,
  ultimo: -1,
  ultima: -1,
}

/**
 * What a sentence says about its panels, in the order they are tried. A match is blanked out
 * before the next is tried, so "griglia orizzontale" is a row and not also "horizontal".
 */
const PREDICATES: { kind: HintKind; pattern: RegExp; value?: number }[] = [
  {
    kind: 'row',
    pattern:
      /griglia orizzontale|in fila|in una riga|su una riga|uno accanto all'altro|affiancat\w*/,
  },
  {
    kind: 'stacked',
    pattern:
      /griglia verticale|in colonna|stanno uno sotto|uno sotto l'altro|uno sopra l'altro|una sotto l'altra/,
  },
  { kind: 'growing', pattern: /crescono in dimensione|via via più grandi/ },
  { kind: 'largest', pattern: /più grande|più ampio/ },
  { kind: 'small', pattern: /più piccol\w*|piccolo pannello|^piccol\w*/ },
  { kind: 'fraction', pattern: /quasi (?:una )?splash/, value: 0.72 },
  { kind: 'fraction', pattern: /due terzi/, value: 2 / 3 },
  { kind: 'fraction', pattern: /un terzo/, value: 1 / 3 },
  { kind: 'fraction', pattern: /metà|mezza pagina/, value: 1 / 2 },
  { kind: 'fraction', pattern: /tre quarti/, value: 3 / 4 },
  { kind: 'fraction', pattern: /un quarto/, value: 1 / 4 },
  { kind: 'fraction', pattern: /maggior parte/, value: 0.6 },
  { kind: 'horizontal', pattern: /orizzontal\w*/ },
  { kind: 'vertical', pattern: /vertical\w*/ },
]

/** A written fraction: `2/3`, `2 / 3`. */
const WRITTEN_FRACTION = /(\d+)\s*\/\s*(\d+)/

const NUMBER = `(?:${Object.keys(NUMBERS).join('|')}|\\d+)`
const ORDINAL = `(?:${Object.keys(ORDINALS).join('|')})`
// What can follow an ordinal used alone as a subject: "il terzo è…", "il quarto e il quinto stanno…"
const ORDINAL_END =
  '(?=\\s+(?:è|e|sta|stanno|sono|occupa|ha|hanno|resta|restano)(?:\\s|,|\\.|$)|\\s*[,.]|$)'

type Subject =
  | { type: 'all' }
  | { type: 'first' | 'last'; n: number }
  | { type: 'list'; items: number[] }
  | { type: 'self' }

const SUBJECTS: { pattern: RegExp; subject: (m: RegExpExecArray) => Subject }[] = [
  {
    // "Tutti i pannelli…", "Pannelli orizzontali.", "Cinque pannelli verticali."
    pattern: /^(?:tutti i pannelli|(?:\w+ )?pannelli (?:orizzontali|verticali))/,
    subject: () => ({ type: 'all' }),
  },
  {
    pattern: new RegExp(`\\b(?:i|gli) (primi|ultimi) (${NUMBER}) pannelli`),
    subject: (m) => ({
      type: m[1] === 'primi' ? 'first' : 'last',
      n: NUMBERS[m[2]] ?? parseInt(m[2], 10),
    }),
  },
  {
    pattern: /\bi pannelli ((?:\d+(?:\s*(?:,|e|ed)\s*)?)+)/,
    subject: (m) => ({ type: 'list', items: (m[1].match(/\d+/g) ?? []).map(Number) }),
  },
  {
    pattern: new RegExp(`\\b(?:il|lo|l')\\s*(${ORDINAL})\\s+pannello\\b`),
    subject: (m) => ({ type: 'list', items: [ORDINALS[m[1]]] }),
  },
  {
    pattern: new RegExp(
      `^(?:il|la)\\s+(${ORDINAL})${ORDINAL_END}(?:\\s+e\\s+(?:il|la)\\s+(${ORDINAL})${ORDINAL_END})?`,
    ),
    subject: (m) => ({
      type: 'list',
      items: [ORDINALS[m[1]], ...(m[2] ? [ORDINALS[m[2]]] : [])],
    }),
  },
]

/** In a panel's description, a sentence about "the panel" is about that panel. */
const SELF = /^(?:il |un )?(?:piccolo |grande )?pannello\b|^il (?:più )?grande\b|^piccolo\b/

/** Lines that are about the page and handled by the parser, not hints. */
const SPLASH_LINE = /^(DOPPIA )?SPLASH PAGE\.?$/

// ---- Recognition ----

/** The sentences of a text: split after `.`, `!`, `?` and at `;`. */
export function sentences(text: string): string[] {
  return text
    .replace(/\n/g, ' ')
    .split(/(?<=[.!?])\s+|\s*;\s*/)
    .map((s) => s.trim())
    .filter(Boolean)
}

function findSubject(s: string, inPanel: boolean): Subject | null {
  for (const { pattern, subject } of SUBJECTS) {
    const m = pattern.exec(s)
    if (m) return subject(m)
  }
  return inPanel && SELF.test(s) ? { type: 'self' } : null
}

function findPredicates(sentence: string): { kind: HintKind; value: number | null }[] {
  let s = sentence
  const found: { kind: HintKind; value: number | null; at: number }[] = []
  const take = (kind: HintKind, m: RegExpExecArray, value: number | null) => {
    found.push({ kind, value, at: m.index })
    s = s.slice(0, m.index) + ' '.repeat(m[0].length) + s.slice(m.index + m[0].length)
  }
  const written = WRITTEN_FRACTION.exec(s)
  if (written && +written[2] > 0) take('fraction', written, +written[1] / +written[2])
  for (const p of PREDICATES) {
    // One fraction per sentence
    if (p.kind === 'fraction' && found.some((f) => f.kind === 'fraction')) continue
    const m = p.pattern.exec(s)
    if (m) take(p.kind, m, p.value ?? null)
  }
  return found.sort((a, b) => a.at - b.at).map(({ kind, value }) => ({ kind, value }))
}

function resolve(subject: Subject, self: number | null, count: number): number[] {
  const range = (a: number, b: number) => Array.from({ length: b - a + 1 }, (_, i) => a + i)
  switch (subject.type) {
    case 'all':
      return range(1, count)
    case 'first':
      return range(1, Math.min(count, subject.n))
    case 'last':
      return range(Math.max(1, count - subject.n + 1), count)
    case 'list':
      return subject.items.map((i) => (i < 0 ? count : i)).filter((i) => i >= 1 && i <= count)
    case 'self':
      return self === null ? [] : [self]
  }
}

/**
 * The hints in a page's notes and panel descriptions. A note sentence that gives no hint is
 * listed as unrecognized (a story note, or layout said in words the vocabulary doesn't know);
 * panel descriptions are mostly about the drawing, so theirs are not listed.
 */
export function extractHints(notes: string[], descriptions: string[]): PageHints {
  const count = descriptions.length
  const hints: Hint[] = []
  const unrecognized: string[] = []

  let previous: Subject | null = null
  for (const note of notes) {
    for (const sentence of sentences(note)) {
      const found = read(sentence, previous, null, count)
      previous = found.subject ?? previous
      if (found.hints.length) hints.push(...found.hints)
      else if (!SPLASH_LINE.test(sentence)) unrecognized.push(sentence)
    }
  }
  descriptions.forEach((description, i) => {
    for (const sentence of sentences(description)) {
      hints.push(...read(sentence, null, i + 1, count).hints)
    }
  })
  return { hints, unrecognized }
}

function read(
  sentence: string,
  previous: Subject | null,
  panel: number | null,
  count: number,
): { hints: Hint[]; subject: Subject | null } {
  const s = sentence.toLowerCase().replace(/’/g, "'")
  const subject = findSubject(s, panel !== null)
  const target = subject ?? previous
  const predicates = findPredicates(s)
  // A panel's own "il pannello" doesn't carry over to the next sentence
  const carried = subject?.type === 'self' ? null : subject
  if (!target || !predicates.length) return { hints: [], subject: carried }
  const panels = resolve(target, panel, count)
  if (!panels.length) return { hints: [], subject: carried }
  return {
    hints: predicates.map((p) => ({ ...p, panels, sentence, panel })),
    subject: carried,
  }
}

// ---- Description ----

/**
 * The words a hint is described with, from the interface's strings: the core holds no sentence
 * of the interface, so another language only needs other words.
 */
export type HintWords = {
  /** `panel 1`, `panels 2 and 3`, `panels 1–4`: the panel list is already joined. */
  who: (list: string, several: boolean) => string
  and: string
  half: string
  /** What a hint says about `who`; `fraction` is `half`, `2/3` or `40%`. */
  kinds: Record<HintKind, (who: string, fraction: string) => string>
}

/** Panel positions as words: `1`, `2 and 3`, `1–4`, `1, 2 and 5`. */
function listPanels(panels: number[], and: string): string {
  const groups: string[] = []
  for (let i = 0; i < panels.length;) {
    let j = i
    while (j + 1 < panels.length && panels[j + 1] === panels[j]! + 1) j++
    if (j - i >= 2) groups.push(`${panels[i]}–${panels[j]}`)
    else for (let k = i; k <= j; k++) groups.push(String(panels[k]))
    i = j + 1
  }
  return groups.length === 1
    ? groups[0]!
    : `${groups.slice(0, -1).join(', ')} ${and} ${groups[groups.length - 1]}`
}

function describeFraction(value: number, half: string): string {
  if (Math.abs(value - 0.5) < 1e-9) return half
  for (let d = 2; d <= 6; d++) {
    const n = Math.round(value * d)
    if (n > 0 && Math.abs(n / d - value) < 1e-9) return `${n}/${d}`
  }
  return `${Math.round(value * 100)}%`
}

/** A hint's meaning in words, as the import report and the tests state it. */
export function describeHint(hint: Hint, words: HintWords): string {
  const list = listPanels(hint.panels, words.and)
  const who = words.who(list, hint.panels.length > 1)
  return words.kinds[hint.kind](who, describeFraction(hint.value ?? 0, words.half))
}
