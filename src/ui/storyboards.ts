// Finding a script's saved work when it opens, and what to tell the user about it.

import { invoke } from '@tauri-apps/api/core'
import { withSeed, type OpenScript } from '../core/load.ts'
import { chapterFingerprint } from '../core/reload.ts'
import {
  matchSaved,
  restoreWork,
  undated,
  type Identity,
  type SavedFile,
  type SetAside,
} from '../core/saved.ts'
import { NEW_STATE, type PageState } from '../core/work.ts'

/** The native side, replaced in tests. */
export type Storage = {
  list: () => Promise<SavedFile[]>
  save: (id: string, text: string) => Promise<void>
  /** Whether a script is surely no longer at this address. */
  gone: (path: string) => Promise<boolean>
}

export const storage: Storage = {
  list: () => invoke('list_storyboards'),
  save: (id, text) => invoke('save_storyboard', { id, text }),
  gone: (path) => invoke('script_gone', { path }),
}

/** The storyboard the open script's work is saved in. */
export type Storyboard = Identity & { id: string; setAside: SetAside[] }

export type Notice =
  /** Layouts set aside, or back, because the panels of these pages changed. */
  | { kind: 'put' | 'back'; pages: number[] }
  /** The script is a copy of this one, and shares its storyboard. */
  | { kind: 'copy'; address: string }
  /** Nothing will be saved: a newer version's file, or the folder can't be read. */
  | { kind: 'newer' | 'unreadable' }
  /** A storyboard can't be read, and it may be this script's. */
  | { kind: 'damaged' }

export type Opened = {
  /** The script, with the proposals its storyboard was made on. */
  script: OpenScript
  pages: PageState[]
  /** Where to save; `null` when the work can't be. */
  storyboard: Storyboard | null
  /** What its file holds, undated; `null` when there is none yet. */
  stored: string | null
  notices: Notice[]
}

/**
 * The saved work of a script: by its address, then by its fingerprint at another address. If the
 * script is gone from there it was moved, and the storyboard follows it; if not, this is a copy.
 */
export async function findWork(
  script: OpenScript & { path: string },
  from: Storage = storage,
): Promise<Opened> {
  const pages = script.chapter.pages.map(() => NEW_STATE)
  const none = (kind: 'newer' | 'unreadable'): Opened => ({
    script,
    pages,
    storyboard: null,
    stored: null,
    notices: [{ kind }],
  })
  let files: SavedFile[]
  try {
    files = await from.list()
  } catch {
    return none('unreadable')
  }
  const fingerprint = chapterFingerprint(script.chapter)
  const { here, elsewhere, newer, damaged } = matchSaved(files, script.path, fingerprint)
  if (newer) return none('newer')
  const own = { address: script.path, name: script.name, fingerprint }
  const found = here ?? elsewhere
  if (!found)
    return {
      script,
      pages,
      storyboard: { id: crypto.randomUUID(), ...own, setAside: [] },
      stored: null,
      notices: damaged ? [{ kind: 'damaged' }] : [],
    }

  const { address, name } = found.storyboard
  const copy = !here && !(await from.gone(address).catch(() => false))
  const seeded = withSeed(script, found.storyboard.seed)
  const restored = restoreWork(seeded, found.storyboard)
  const notices: Notice[] = []
  if (copy) notices.push({ kind: 'copy', address })
  if (restored.put.length) notices.push({ kind: 'put', pages: restored.put })
  if (restored.back.length) notices.push({ kind: 'back', pages: restored.back })
  return {
    script: seeded,
    pages: restored.pages,
    storyboard: {
      id: found.id,
      ...own,
      ...(copy ? { address, name } : {}),
      setAside: restored.setAside,
    },
    stored: undated(found.storyboard),
    notices,
  }
}
