// The chapter as the parser understands it: pages, panels, notes and balloons, with the light
// warnings of the import report. Plain data, so it can be saved, compared and tested.

import type { DocxRun } from './docx.ts'
import type { Hint } from './hints.ts'

export type BalloonType = 'dialogue' | 'thought' | 'caption' | 'narration' | 'sfx'

export type Balloon = {
  type: BalloonType
  /** The label without modifiers, in capitals (`MARA`, `SFX`, `NARRAZIONE DI MARA`); `''` when unlabeled. */
  speaker: string
  /** What the label had in brackets, in lower case: `pensa`, `off`, `porta`… */
  modifiers: string[]
  /** Spoken from outside the panel: `(OFF)`. */
  off: boolean
  /** A dialogue paragraph without `NAME:`: kept, with no speaker. */
  unlabeled: boolean
  /** The text with its emphasis, without the label; tabs and spaces at the ends removed. */
  runs: DocxRun[]
  text: string
}

/** The shot named in a panel's description, which can weigh on its size. */
export type Shot =
  | 'CAMPO LUNGHISSIMO'
  | 'CAMPO LUNGO'
  | 'TOTALE'
  | 'CAMPO MEDIO'
  | 'PRIMO PIANO'
  | 'PRIMISSIMO PIANO'
  | 'PARTICOLARE'
  | "DALL'ALTO"
  | 'DAL BASSO'
  | 'CONTROCAMPO'
  | 'TRANSIZIONE'

export type Panel = {
  /** The number written in the script, which may skip or repeat. */
  number: number
  /** The description, its paragraphs joined by `\n`; `''` for a placeholder panel. */
  description: string
  shot: Shot | null
  balloons: Balloon[]
}

export type Page = {
  number: number
  /** The second number of a double page heading (`PAGINA 18 & 19`). */
  number2: number | null
  /** The heading as written. */
  heading: string
  /** The panel count the heading declares, if any. Only a check: the panels found are what counts. */
  declaredPanels: number | null
  /** Paragraphs that are not panels: before the first panel, or layout sentences after it. */
  notes: string[]
  panels: Panel[]
  /** Balloons before the first panel. */
  orphanBalloons: Balloon[]
  /** A double page, from the heading or from the `DOPPIA SPLASH PAGE` line. */
  double: boolean
  /** A single page with one panel (`SPLASH PAGE`, as its own line or in a panel). */
  splash: boolean
  /** Layout hints from the notes and the panel descriptions. */
  hints: Hint[]
  /** Note sentences that give no hint: story notes, or layout in words the vocabulary lacks. */
  unrecognizedNotes: string[]
}

/** Light warnings, never blocking. `page` is the page number, `null` before the first page. */
export type ImportWarning =
  | { kind: 'count-mismatch'; page: number; declared: number; found: number }
  | { kind: 'numbering-gap'; page: number; numbers: number[] }
  | { kind: 'no-panels'; page: number }
  | { kind: 'orphan-balloon'; page: number; text: string }
  | { kind: 'double-heading-without-line'; page: number }
  | { kind: 'double-line-without-heading'; page: number }
  | { kind: 'not-a-print-spread'; page: number; number2: number }
  | { kind: 'splash-with-several-panels'; page: number; panels: number }
  /** A paragraph in the heading style that is not a page heading: kept nowhere, so reported. */
  | { kind: 'unrecognized-heading'; page: number | null; text: string }
  /** Text between the title and author lines and the first page: kept nowhere, so reported. */
  | { kind: 'text-before-first-page'; text: string }
  /** Tables are not part of the script format: reported, not read. */
  | { kind: 'table'; page: number | null }

export type WarningKind = ImportWarning['kind']

export type Chapter = {
  title: string
  author: string
  pages: Page[]
  warnings: ImportWarning[]
  /** Empty paragraphs, ignored. */
  emptyParagraphs: number
}
