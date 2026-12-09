// What the app holds while it runs: the open script, or why the last one didn't open. Nothing is
// saved yet (M3): closing the app forgets it.

import { OpenError, openScript, type OpenErrorCode, type OpenScript } from '../core/load.ts'
import type { Chosen } from './files.ts'

class Session {
  /**
   * Kept raw, without Svelte's deep proxies: a chapter is never changed in place, only replaced,
   * and the core compares its objects by identity (a hint and its result in a proposal).
   */
  script: OpenScript | null = $state.raw(null)
  /** The proposal shown on each page, by index; a page missing here shows its first. */
  selected: number[] = $state.raw([])
  /** The name of the file being opened, to say so while it is read. */
  opening: string | null = $state(null)
  /** The last file that didn't open, and why. The open script, if any, stays. */
  error: { name: string; code: OpenErrorCode } | null = $state(null)
}

export const session = new Session()

/** Opens the script the user chooses; nothing changes when they cancel. */
export async function open(choose: () => Promise<Chosen | null>) {
  const chosen = await choose()
  if (!chosen) return
  session.opening = chosen.name
  try {
    const file = await chosen.read()
    const script = await openScript(file.bytes, file.name, file.path)
    session.script = script
    session.selected = script.chapter.pages.map(() => 0)
    session.error = null
  } catch (e) {
    if (!(e instanceof OpenError)) throw e
    session.error = { name: chosen.name, code: e.code }
  } finally {
    session.opening = null
  }
}

/** Shows the proposal `by` places along on a page; after the last comes the first again. */
export function stepProposal(page: number, by: number) {
  const count = session.script?.proposals[page]?.proposals.length ?? 0
  if (count === 0) return
  session.selected = session.selected.map((n, i) => (i === page ? (n + by + count) % count : n))
}
