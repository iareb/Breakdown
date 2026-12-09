// What the page view says beside the page: why the layout shown looks as it does, the page's
// warnings, and its notes with what was read in them. Plain data with its sentences already
// written. The hints and warnings are the report's, so the two can't disagree.

import { scriptDiff } from '../core/edit.ts'
import { sentences } from '../core/hints.ts'
import type { OpenScript } from '../core/load.ts'
import type { Page } from '../core/script.ts'
import type { LayoutTree } from '../core/tree.ts'
import { strings } from '../strings.ts'
import type { Followed, Report } from './report.ts'

export type Reason =
  /** A layout hint of the script, and how the proposal shown follows it. */
  | { kind: 'hint'; followed: Followed; text: string; sentence: string; where: string }
  /** A panel a little larger or smaller because of its shot. */
  | { kind: 'shot'; larger: boolean; text: string; source: string }

export type Note = { text: string; read: 'yes' | 'partly' | 'no' }

export type PageDetails = {
  reasons: Reason[]
  /** How the user's layout differs from the script; a proposal never does. */
  differs: string[]
  warnings: string[]
  notes: Note[]
}

/** What a layout changes of the script, in words: panels added, merged, read in another order. */
export function differences(layout: LayoutTree | null | undefined): string[] {
  if (!layout) return []
  const d = strings.differences
  const { added, merged, order, inOrder } = scriptDiff(layout)
  return [
    ...(added ? [d.added(added)] : []),
    ...merged.map(d.merged),
    ...(inOrder ? [] : [d.order(order)]),
  ]
}

/** How much of a note was read as layout, from the sentences that gave no hint. */
function readNote(page: Page, text: string): Note {
  const all = sentences(text)
  const unread = all.filter((s) => page.unrecognizedNotes.includes(s)).length
  return { text, read: unread === 0 ? 'yes' : unread < all.length ? 'partly' : 'no' }
}

export function pageDetails(
  script: OpenScript,
  report: Report,
  index: number,
  /** The user's layout, when the page has one. */
  layout: LayoutTree | null = null,
): PageDetails {
  const s = strings.pageView
  const page = script.chapter.pages[index]!
  return {
    reasons: [
      ...report.hints
        .filter((h) => h.page.index === index)
        .map((h) => ({
          kind: 'hint' as const,
          followed: h.followed,
          text: h.meaning,
          sentence: h.sentence,
          where: h.where,
        })),
      // A shot weighs against the other panels: alone on its page it changes nothing. And only in
      // the proposals: a layout of the user's is as they made it
      ...(page.panels.length > 1 && !layout ? script.proposals[index]!.shots : []).map(
        ({ panel, shot, weight }) => ({
          kind: 'shot' as const,
          larger: weight > 0,
          text: weight > 0 ? s.larger(panel) : s.smaller(panel),
          source: s.shot(shot, weight),
        }),
      ),
    ],
    differs: differences(layout),
    warnings: report.warnings.filter((w) => w.page?.index === index).map((w) => w.text),
    notes: page.notes.map((text) => readNote(page, text)),
  }
}
