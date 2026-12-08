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
    session.script = await openScript(file.bytes, file.name, file.path)
    session.error = null
  } catch (e) {
    if (!(e instanceof OpenError)) throw e
    session.error = { name: chosen.name, code: e.code }
  } finally {
    session.opening = null
  }
}
