// What the app holds while it runs: the open script, or why the last one didn't open. Nothing is
// saved yet (M3): closing the app forgets it.

import { OpenError, openScript, type OpenErrorCode, type OpenScript } from '../core/load.ts'
import type { Chosen } from './files.ts'

export type Session = {
  script: OpenScript | null
  /** The name of the file being opened, to say so while it is read. */
  opening: string | null
  /** The last file that didn't open, and why. The open script, if any, stays. */
  error: { name: string; code: OpenErrorCode } | null
}

export const session: Session = $state({ script: null, opening: null, error: null })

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
