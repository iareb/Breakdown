import type { OpenErrorCode } from './core/load.ts'

/** `1 page`, `3 pages`. */
const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

/**
 * Every sentence the interface shows, in one place. Components import from here and never
 * write user-facing text inline, so an Italian version can be added later without touching
 * them (docs/design.md, "Interface language").
 */
export const strings = {
  appName: 'Breakdown',
  tagline: 'From comic script to page breakdowns.',
  dismiss: 'Dismiss',
  /** The opening screen, until the archive replaces it (M4). */
  start: {
    open: 'Open script…',
    opening: 'Opening…',
    hint: 'A chapter script in Word format (.docx). Breakdown only reads it, never changes it.',
    fileFilter: 'Word documents',
  },
  chapter: {
    openAnother: 'Open another script…',
    untitled: 'Untitled chapter',
    pages: (n: number) => count(n, 'page', 'pages'),
    panels: (n: number) => count(n, 'panel', 'panels'),
    balloons: (n: number) => count(n, 'balloon', 'balloons'),
    warnings: (n: number) => (n ? count(n, 'warning', 'warnings') : 'no warnings'),
  },
  /** Why a script didn't open. */
  openError: {
    title: (name: string) => `${name} didn’t open`,
    'not-zip': 'It isn’t a Word document (.docx).',
    'old-or-protected':
      'It is an old Word document (.doc), or one protected by a password. Save it in Word as .docx, without a password, and open it again.',
    'not-docx': 'It is a ZIP archive, but not a Word document.',
    damaged: 'The Word document is damaged, or only partly copied. Open it in Word to check it.',
    'not-found': 'The file isn’t there any more.',
    denied: 'Breakdown isn’t allowed to read the file.',
    'too-large': 'The file is too large to be a script.',
    unreadable: 'The file can’t be read.',
    'no-pages':
      'No pages found in it. Breakdown reads scripts whose pages start with a heading such as “PAGINA 1”.',
  } satisfies Record<OpenErrorCode, string> & { title: (name: string) => string },
  /** Printed in the storyboard PDF. */
  storyboard: {
    added: 'added',
    addedPanel: 'Added panel, no text',
    footer: (title: string, page: string) => `${title} · p. ${page}`,
  },
} as const
