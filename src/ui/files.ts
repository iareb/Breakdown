// Getting a script's bytes from the system: the open dialog and Rust in the app, a file input
// in a plain browser (`pnpm dev`), where Tauri isn't there.

import { invoke, isTauri } from '@tauri-apps/api/core'
import { open } from '@tauri-apps/plugin-dialog'
import { OpenError, type OpenErrorCode } from '../core/load.ts'
import { strings } from '../strings.ts'

/** A script file read into memory. */
export type ScriptFile = { name: string; path: string | null; bytes: Uint8Array }

/** A file the user chose, to be read. */
export type Chosen = { name: string; read: () => Promise<ScriptFile> }

/** Whether the system's dialog is there; otherwise the interface shows a file input. */
export const hasDialog = isTauri()

const NATIVE_ERRORS: OpenErrorCode[] = ['not-found', 'denied', 'too-large', 'unreadable']

/** The last part of a path, with either separator. */
export const fileName = (path: string) => path.split(/[\\/]/).pop() || path

/** Reads the script at `path` through Rust; throws `OpenError` when it can't. */
export async function readScript(path: string): Promise<ScriptFile> {
  try {
    const buffer = await invoke<ArrayBuffer>('read_script', { path })
    return { name: fileName(path), path, bytes: new Uint8Array(buffer) }
  } catch (e) {
    const code = NATIVE_ERRORS.find((c) => c === e) ?? 'unreadable'
    throw new OpenError(code)
  }
}

/** Asks for a script with the system's dialog; `null` when cancelled. */
export async function pickScript(): Promise<Chosen | null> {
  const path = await open({
    multiple: false,
    directory: false,
    filters: [{ name: strings.start.fileFilter, extensions: ['docx'] }],
  })
  return path ? { name: fileName(path), read: () => readScript(path) } : null
}

/** A file from a file input, without a path. */
export function fromInput(file: File): Chosen {
  return {
    name: file.name,
    read: async () => ({
      name: file.name,
      path: null,
      bytes: new Uint8Array(await file.arrayBuffer()),
    }),
  }
}
