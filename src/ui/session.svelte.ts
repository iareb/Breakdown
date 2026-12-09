// What the app holds while it runs: the open script with the user's work on it, or why the last
// one didn't open. The work is saved at every change in the storyboard's file; the layout settings
// are kept in the webview's storage until the archive settles where settings live (M4).

import type { LayoutOptions } from '../core/layout.ts'
import {
  OpenError,
  openScript,
  proposeAgain,
  type OpenErrorCode,
  type OpenScript,
} from '../core/load.ts'
import { chooseProposal, NEW_STATE, type PageState } from '../core/work.ts'
import { dated, writeSaved } from '../core/saved.ts'
import { readSettings, writeSettings } from '../core/settings.ts'
import { hasDialog, type Chosen } from './files.ts'
import { Saver, type SaveState } from './saver.ts'
import { findWork, storage, type Notice, type Opened, type Storyboard } from './storyboards.ts'

const STORED = 'breakdown.layout'

/** The settings kept from the last time; the defaults where the storage can't be read. */
function storedOptions(): LayoutOptions {
  try {
    return readSettings(localStorage.getItem(STORED))
  } catch {
    return readSettings(null)
  }
}

class Session {
  /**
   * Kept raw, without Svelte's deep proxies: a chapter is never changed in place, only replaced,
   * and the core compares its objects by identity (a hint and its result in a proposal).
   */
  script: OpenScript | null = $state.raw(null)
  /** The user's work on each page, by index, with its history. */
  pages: PageState[] = $state.raw([])
  /** The same without the history: what the pages show. */
  work = $derived(this.pages.map((p) => p.work))
  /** Where the work is saved; `null` in a plain browser, or when it can't be. */
  storyboard: Storyboard | null = $state.raw(null)
  saved: SaveState = $state('idle')
  /** Asking whether to leave a script whose last changes can't be saved; takes the answer. */
  losing: ((leave: boolean) => void) | null = $state.raw(null)
  /** What to tell about the saved work, until dismissed. */
  notices: Notice[] = $state.raw([])
  /** Margin, gutter and shot weights, for every script. */
  options: LayoutOptions = $state.raw(storedOptions())
  /** The name of the file being opened, to say so while it is read. */
  opening: string | null = $state(null)
  /** The last file that didn't open, and why. The open script, if any, stays. */
  error: { name: string; code: OpenErrorCode } | null = $state(null)
}

export const session = new Session()

let saver: Saver | null = null

/** The open storyboard's file as it should be now. */
const current = (script: OpenScript, storyboard: Storyboard) =>
  writeSaved(script, storyboard, session.work, storyboard.setAside)

/** Saves the open storyboard, if anything in it changed. */
function save() {
  const { script, storyboard } = session
  if (script && storyboard) saver?.save(current(script, storyboard))
}

async function confirmLosing(): Promise<boolean> {
  const leave = await new Promise<boolean>((answer) => (session.losing = answer))
  session.losing = null
  return leave
}

/** Tries again after a failed save. */
export const saveAgain = () => saver?.flush()

/** Puts a script on the screen with its work, and starts saving it. */
function show({ script, pages, storyboard, stored, notices }: Opened) {
  session.script = script
  session.pages = pages
  session.storyboard = storyboard
  session.notices = notices
  session.saved = stored === null ? 'idle' : 'saved'
  saver = null
  if (!storyboard) return
  const mine = new Saver(
    // A script only looked at gets no file
    stored ?? current(script, storyboard),
    (text) => storage.save(storyboard.id, dated(text, new Date())),
    (state) => {
      if (saver === mine) session.saved = state
    },
  )
  saver = mine
  // Moved, renamed or changed since: the file says so from now on
  save()
}

/** Opens the script the user chooses; nothing changes when they cancel. */
export async function open(choose: () => Promise<Chosen | null>) {
  const chosen = await choose()
  if (!chosen) return
  session.opening = chosen.name
  try {
    const file = await chosen.read()
    const script = await openScript(file.bytes, file.name, file.path, session.options)
    const { path } = script
    // The last script's work first: what isn't written is lost when another takes its place
    if (saver && !(await saver.flush()) && !(await confirmLosing())) return
    const opened: Opened =
      path && hasDialog
        ? await findWork({ ...script, path })
        : {
            script,
            pages: script.chapter.pages.map(() => NEW_STATE),
            storyboard: null,
            stored: null,
            notices: [],
          }
    show(opened)
    session.error = null
  } catch (e) {
    if (!(e instanceof OpenError)) throw e
    session.error = { name: chosen.name, code: e.code }
  } finally {
    session.opening = null
  }
}

/** Changes some settings: kept for the next time, and the open script proposed again at once. */
export function changeOptions(change: Partial<LayoutOptions>) {
  session.options = { ...session.options, ...change }
  try {
    localStorage.setItem(STORED, writeSettings(session.options))
  } catch {
    // Storage full or refused: the settings still hold until the app closes
  }
  if (!session.script) return
  const chosen = session.work.map((w) => w.proposal)
  const again = proposeAgain(session.script, chosen, session.options)
  session.script = again.script
  session.pages = session.pages.map((p, i) => ({
    ...p,
    work: { ...p.work, proposal: again.selected[i]! },
  }))
  save()
}

/** Changes the user's work on one page. */
export function changePage(index: number, change: (state: PageState) => PageState) {
  session.pages = session.pages.map((p, i) => (i === index ? change(p) : p))
  save()
}

/** Shows the proposal `by` places along on a page; after the last comes the first again. */
export function stepProposal(index: number, by: number) {
  const count = session.script?.proposals[index]?.proposals.length ?? 0
  if (count === 0) return
  changePage(index, (p) => chooseProposal(p, (p.work.proposal + by + count) % count))
}
