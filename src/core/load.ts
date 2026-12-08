// Opening a script: its bytes read as a DOCX, parsed into a chapter, every page proposed.
// Where the bytes come from (the system's dialog, a file input) is the interface's business.

import { DocxError, readDocx, type DocxErrorCode } from './docx.ts'
import {
  DEFAULT_LAYOUT_OPTIONS,
  proposeChapter,
  type LayoutOptions,
  type PageProposals,
} from './layout.ts'
import { parseScript } from './parse.ts'
import type { Chapter } from './script.ts'

/** A script open in the app. */
export type OpenScript = {
  /** The file's name, as the system gives it. */
  name: string
  /** Where the file is, to read it again; `null` when the bytes came without one. */
  path: string | null
  chapter: Chapter
  /** Each page's proposals, in the chapter's order. */
  proposals: PageProposals[]
  /** The options the proposals were made with: margin, gutter, shot weights. */
  options: LayoutOptions
}

/**
 * Why a script didn't open: the DOCX can't be read (`DocxErrorCode`), the file can't be read
 * (from the native side), or it is a document without a single page heading.
 */
export type OpenErrorCode =
  DocxErrorCode | 'not-found' | 'denied' | 'too-large' | 'unreadable' | 'no-pages'

export class OpenError extends Error {
  readonly code: OpenErrorCode

  constructor(code: OpenErrorCode) {
    super(code)
    this.name = 'OpenError'
    this.code = code
  }
}

/** Reads, parses and proposes a script; throws `OpenError`. The file name seeds the proposals. */
export async function openScript(
  bytes: Uint8Array,
  name: string,
  path: string | null,
  options: LayoutOptions = DEFAULT_LAYOUT_OPTIONS,
): Promise<OpenScript> {
  let chapter: Chapter
  try {
    chapter = parseScript(await readDocx(bytes))
  } catch (e) {
    if (e instanceof DocxError) throw new OpenError(e.code)
    throw e
  }
  if (!chapter.pages.length) throw new OpenError('no-pages')
  return { name, path, chapter, proposals: proposeChapter(chapter, options, name), options }
}

export type ChapterCounts = { pages: number; panels: number; balloons: number; warnings: number }

/** The numbers the interface shows first. A double page counts once. */
export function chapterCounts(chapter: Chapter): ChapterCounts {
  let panels = 0
  let balloons = 0
  for (const page of chapter.pages) {
    panels += page.panels.length
    balloons += page.orphanBalloons.length
    for (const panel of page.panels) balloons += panel.balloons.length
  }
  return { pages: chapter.pages.length, panels, balloons, warnings: chapter.warnings.length }
}
