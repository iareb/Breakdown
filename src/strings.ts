import type { HintWords } from './core/hints.ts'
import type { OpenErrorCode } from './core/load.ts'
import type { BalloonType, ImportWarning, WarningKind } from './core/script.ts'
import type { Reshaped } from './ui/tools.ts'

/** `1 page`, `3 pages`. */
const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

/** Each warning in words, from its details. */
type WarningTexts = {
  [K in WarningKind]: (warning: Extract<ImportWarning, { kind: K }>) => string
}

/** Frames by their script panels: "2, 3 + 4, an added one". */
const frames = (list: number[][]) => list.map((ids) => ids.join(' + ') || 'an added one').join(', ')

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
    tabs: { pages: 'Pages', spreads: 'Spreads', report: 'Report' },
    /** What the panels show. */
    modes: { structure: 'Structure', text: 'Text', lettering: 'Lettering' },
    size: 'Size',
    page: (label: string) => `Page ${label}`,
    panels: (n: number) => (n === 1 ? '1 panel' : `${n} panels`),
    noPanels: 'No panels',
    open: (label: string) => `Open page ${label}`,
  },
  /** One page, open on its own. */
  /** How a layout differs from the script. */
  differences: {
    added: (n: number) => (n === 1 ? '1 added panel' : `${n} added panels`),
    merged: (panels: number[]) => `panels ${panels.join(' + ')} in one frame`,
    order: (panels: number[]) => `read in the order ${panels.join(', ')}`,
  },
  /** The tools for the selected panel. */
  tools: {
    title: 'Selected panel',
    hint: 'Click a panel to select it, drag a border to move it (with Alt, without snapping).',
    selection: (panels: number[], w: number, h: number) =>
      `${!panels.length ? 'Added panel' : `${panels.length > 1 ? 'Panels' : 'Panel'} ${panels.join(' + ')}`} · ${w >= h ? 'horizontal' : 'vertical'} · ${Math.round(w)} × ${Math.round(h)} mm`,
    select: 'Select a panel first',
    splitCols: 'Split ↔',
    splitColsTitle: 'In two, side by side: the second is an added panel, without text',
    splitRows: 'Split ↕',
    splitRowsTitle: 'In two, one above the other: the second is an added panel, without text',
    separateCols: 'Separate ↔',
    separateRows: 'Separate ↕',
    separateTitle: 'The merged panels back in two frames',
    tooSmall: 'A panel would be smaller than 14 mm',
    remove: 'Delete',
    removeTitle: 'Delete this added panel (Del)',
    removeScript: 'Only added panels can be deleted: merge a script panel with another',
    merge: (towards: 'left' | 'right' | 'up' | 'down', panels: number[]) =>
      `Merge ${{ left: '←', right: '→', up: '↑', down: '↓' }[towards]} ${panels.join(' + ') || 'added'}`,
    mergeTitle: (panels: number[]) =>
      panels.length
        ? `One frame, also with ${panels.length > 1 ? 'panels' : 'panel'} ${panels.join(' + ')}`
        : 'Takes the space of the added panel',
    mergeNone: {
      cols: { before: 'Merge ←', after: 'Merge →' },
      rows: { before: 'Merge ↑', after: 'Merge ↓' },
    },
    noNeighbour: 'No panel of its group on this side',
    horizontal: 'Horizontal',
    vertical: 'Vertical',
    alreadyHorizontal: 'It is already horizontal',
    alreadyVertical: 'It is already vertical',
    shapeTitle: ({ turned, others }: Reshaped) =>
      `${turned ? 'Turns its group' : 'Changes the proportions of its group'}${others.length ? `; changes the shape of ${frames(others)} too` : ''}`,
    shapeImpossible: 'Not possible without upsetting the page',
    /** After a change of shape, on one line. */
    reshaped: ({ turned, others }: Reshaped) =>
      others.length
        ? `${turned ? 'Group turned. ' : ''}Also reshaped: ${frames(others)}`
        : turned
          ? 'Group turned, no other panel reshaped'
          : 'No other panel reshaped',
    swap: 'Swap with…',
    swapTitle: 'Then click the other panel: the two change places, the frames stay',
    swapping: 'Click the panel to swap with',
    group: { cols: 'Group ↔', rows: 'Group ↕' },
    groupTitle: {
      cols: (panels: number[]) => `The panels of its group (${panels.join(', ')}) side by side`,
      rows: (panels: number[]) =>
        `The panels of its group (${panels.join(', ')}) one above the other`,
    },
    groupAlready: 'Its group is already like this',
    groupAlone: 'The only panel on the page',
  },
  pageView: {
    back: '← Back',
    previous: 'Previous page',
    next: 'Next page',
    zoomIn: 'Zoom in',
    zoomOut: 'Zoom out',
    zoom: (zoom: number) => `${Math.round(zoom * 100)}%`,
    fit: 'Fit',
    proposal: (n: number, of: number) => `Proposal ${n} of ${of}`,
    previousProposal: 'Previous proposal',
    another: 'Another proposal ▶',
    undo: 'Undo',
    undoTitle: 'Undo (Ctrl+Z)',
    redo: 'Redo',
    redoTitle: 'Redo (Ctrl+Y)',
    edited: 'Edited by you',
    reset: (n: number) => `Back to proposal ${n}`,
    asScript: 'Same panels as the script, in its order',
    differs: (list: string[]) => `Differs from the script: ${list.join('; ')}`,
    frame: 'Margin and gutter of this page',
    frameReset: 'As in the settings',
    why: 'Why this layout',
    whyEdited: 'The script’s hints, in your layout',
    noReasons: 'The script says nothing about the size or place of the panels.',
    larger: (panel: number) => `panel ${panel} a bit larger`,
    smaller: (panel: number) => `panel ${panel} a bit smaller`,
    shot: (shot: string, weight: number) =>
      `${shot}, weight ${weight > 0 ? '+' : '−'}${Math.abs(weight)}: a light preference`,
    warnings: 'Warnings',
    notes: 'Page notes',
    /** Whether a note's sentences were read as layout hints. */
    noteRead: { yes: 'read as layout', partly: 'partly read as layout', no: 'not a layout hint' },
    script: 'Script',
    panel: (n: number) => `Panel ${n}`,
    writtenAs: (n: number) => `numbered ${n} in the script`,
    noDescription: 'No description',
    outside: 'Before the first panel',
    noSpeaker: 'No speaker',
    thought: 'thought',
    off: 'off',
  },
  /** The marks on a page of the grid. */
  marks: {
    edited: 'edited',
    differs: '≠ script',
    frame: 'own margins',
    frameTitle: (margin: number | null, gutter: number | null) =>
      `Only on this page: ${[margin !== null && `margin ${margin} mm`, gutter !== null && `gutter ${gutter} mm`].filter(Boolean).join(', ')}`,
    editedTitle: 'This page has a layout of yours: proposals and settings don’t recompute it',
    double: 'double',
    splash: 'splash',
    hints: (n: number) => `✎ ${n}`,
    hintsTitle: 'Layout hints read from the script',
    notFollowed: (n: number) => `${n} not followed`,
    notFollowedTitle: 'Layout hints the layout shown doesn’t follow, or only partly',
    warnings: (n: number) => `⚠ ${n}`,
  },
  /** The pages as printed. */
  spreads: {
    intro:
      'As the comic is printed: page 1 alone on the right, then 2–3, 4–5… Click a page to open it.',
    legendOut: 'last panel before a page turn',
    legendIn: 'first panel after it',
    turnOut: '↻ page turn',
    turnIn: '▶ after the turn',
    double: (label: string) => `Double page ${label}`,
    pair: (left: number | null, right: number | null) => `Pages ${left ?? '·'} | ${right ?? '·'}`,
    notPrinted: 'not a printed spread',
    notPrintedTitle:
      'The double page starts on an odd page, so the printed comic can’t show it across a spread.',
    thenTurn: '↻ then turn',
    insideCover: 'inside cover',
    insideBackCover: 'inside back cover',
    /** A side left empty because the double page after it can't start there. */
    emptySide: 'empty',
    missing: (n: number) => `page ${n} missing`,
  },
  /** The layout settings. */
  settings: {
    title: 'Settings',
    close: 'Close settings',
    page: 'Pages',
    margin: 'Margin',
    gutter: 'Gutter',
    mm: (n: number) => `${n} mm`,
    shots: 'Shots and panel size',
    useShots: 'Let shots weigh on panel sizes',
    shotsNote:
      'A light preference: what the script says about the layout counts far more. Each +1 gives about 25% more area, each −1 about 20% less.',
    weight: (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '0'),
    less: (shot: string) => `Less weight to ${shot}`,
    more: (shot: string) => `More weight to ${shot}`,
    reset: 'Restore the defaults',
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
  saving: {
    saved: 'Saved',
    failed: 'The last changes aren’t saved: the storyboard’s file can’t be written.',
    again: 'Try again',
    losingTitle: 'Changes not saved',
    losing:
      'The last changes to this storyboard can’t be saved. Opening another script loses them.',
    leave: 'Open anyway',
    stay: 'Stay here',
  },
  /** What was found of the work saved on a script, when it opens. */
  notices: {
    put: (pages: string) =>
      `The script changed: ${pages} no longer has the panels of your layout, so it shows a proposal. Your layout is kept, and comes back if the panels do.`,
    putMany: (pages: string) =>
      `The script changed: ${pages} no longer have the panels of your layouts, so they show a proposal. Your layouts are kept, and come back if the panels do.`,
    back: (pages: string) => `The panels are back, and so is your layout: ${pages}.`,
    copy: (address: string) =>
      `This is a copy of ${address}: the two share the same work, until one of them changes.`,
    newer:
      'The work on this script was saved by a newer version of Breakdown. It is left as it is: what you change here won’t be saved.',
    unreadable: 'The saved work can’t be read. What you change here won’t be saved.',
    damaged:
      'A saved storyboard is damaged, and it may be this script’s. Its file is left as it is, and the work starts again in a new one.',
    pages: (numbers: number[]) => `${numbers.length > 1 ? 'pages' : 'page'} ${numbers.join(', ')}`,
  },
  /** What a layout hint says; the tests use the same words. */
  hint: {
    who: (list, several) => `${several ? 'panels' : 'panel'} ${list}`,
    and: 'and',
    half: 'half',
    kinds: {
      largest: (who) => `${who} largest`,
      small: (who) => `${who} small`,
      fraction: (who, fraction) => `${who} about ${fraction} of the page`,
      horizontal: (who) => `${who} horizontal`,
      vertical: (who) => `${who} vertical`,
      stacked: (who) => `${who} stacked`,
      row: (who) => `${who} in a row`,
      growing: (who) => `${who} growing in size`,
    },
  } satisfies HintWords,
  /** The import report. */
  report: {
    title: 'Import report',
    numbers: {
      pages: (n: number) => (n === 1 ? 'page' : 'pages'),
      panels: (n: number) => (n === 1 ? 'panel' : 'panels'),
      balloons: (n: number) => (n === 1 ? 'balloon' : 'balloons'),
      hintsFollowed: 'layout hints followed by the pages',
      undeclared: 'pages without a declared panel count',
      warnings: (n: number) => (n === 1 ? 'warning' : 'warnings'),
    },
    readTitle: 'What was read',
    balloonTypes: {
      dialogue: (n: number) => count(n, 'dialogue', 'dialogues'),
      thought: (n: number) => count(n, 'thought', 'thoughts'),
      caption: (n: number) => count(n, 'caption', 'captions'),
      narration: (n: number) => count(n, 'narration', 'narrations'),
      sfx: (n: number) => `${n} SFX`,
    } satisfies Record<BalloonType, (n: number) => string>,
    noBalloons: 'No balloons',
    emptyParagraphs: (n: number) => `${count(n, 'empty paragraph', 'empty paragraphs')} ignored`,
    orphanBalloons: (n: number) =>
      `${count(n, 'balloon', 'balloons')} before the first panel of a page, kept outside the panels`,
    unlabeledBalloons: (n: number) =>
      `${count(n, 'dialogue paragraph', 'dialogue paragraphs')} without “NAME:”, kept as balloons without a speaker`,
    undeclaredNote:
      'A page without a declared count is normal in a script being written: the panels found are what counts.',
    doublesTitle: 'Double pages and splashes',
    double: 'Double page, a printed spread',
    doubleOwnSpread: 'Double page, on a spread of its own',
    splash: 'Splash page',
    none: 'None',
    warningsTitle: 'Warnings',
    hintsTitle: 'Layout hints read',
    hintColumns: { page: 'Page', meaning: 'Hint', sentence: 'As written', followed: 'Layout' },
    followed: { yes: 'followed', partly: 'partly', no: 'not followed', unused: 'not used' },
    hintUnusedNote: 'Not used: a hint about several panels names only one.',
    inPanel: (panel: number) => `in panel ${panel}`,
    inNotes: 'in the page notes',
    unrecognizedTitle: 'Note sentences without a layout hint',
    unrecognizedNote:
      'Story notes, or layout in words Breakdown doesn’t know yet. They stay visible on their page.',
    page: (label: string) => `p. ${label}`,
    noPage: 'before the first page',
  },
  /** Each warning of the import report. */
  warning: {
    'count-mismatch': (w) => `The heading says ${w.declared} panels; the page has ${w.found}.`,
    'numbering-gap': (w) =>
      `The panels are numbered ${w.numbers.join(', ')}, not 1 to ${w.numbers.length}.`,
    'no-panels': () => 'No panels: there is nothing to lay out.',
    'orphan-balloon': (w) =>
      `A balloon before the first panel (“${w.text}”): kept, outside the panels.`,
    'double-heading-without-line': () =>
      'The heading names two pages, but no line says DOPPIA SPLASH PAGE: taken as a double page.',
    'double-line-without-heading': () =>
      'A line says DOPPIA SPLASH PAGE, but the heading names one page: taken as a double page.',
    'not-a-print-spread': () =>
      'Not an even page and the next one, so it can’t be a printed spread: it gets a spread of its own.',
    'splash-with-several-panels': (w) =>
      `Marked as a splash or double page, but it has ${w.panels} panels.`,
    'unrecognized-heading': (w) =>
      `A paragraph in the heading style that is not a page heading (“${w.text}”): not used.`,
    'text-before-first-page': (w) =>
      `Text between the title and the first page (“${w.text}”): not used.`,
    table: () => 'A table: tables are not part of the script format, so it was not read.',
  } satisfies WarningTexts,
  /** Printed in the storyboard PDF. */
  storyboard: {
    added: 'added',
    addedPanel: 'Added panel, no text',
    footer: (title: string, page: string) => `${title} · p. ${page}`,
  },
} as const
