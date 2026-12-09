import { expect, it } from 'vitest'
import { writeDocx } from '../../scripts/docx.ts'
import { fixtureScripts } from '../../scripts/fixtures.ts'
import { openScript, type OpenScript } from '../core/load.ts'
import { chapterFingerprint, NEW_WORK } from '../core/reload.ts'
import { dated, writeSaved, type SavedFile } from '../core/saved.ts'
import { findWork, type Storage } from './storyboards.ts'

const basic = fixtureScripts()[0]!
const at = async (path: string) =>
  (await openScript(writeDocx(basic), 'basic.docx', path)) as OpenScript & { path: string }
const script = await at('/a/basic.docx')
const fingerprint = chapterFingerprint(script.chapter)

const chosen = script.chapter.pages.map((_, i) => ({ ...NEW_WORK, proposal: i === 4 ? 2 : 0 }))
const identity = { address: script.path, name: script.name, fingerprint }
const text = writeSaved(script, identity, chosen, [])
const saved = { id: 's1', text: dated(text, new Date(0)) }

const storage = (files: SavedFile[], gone = false): Storage => ({
  list: async () => files,
  save: async () => {},
  gone: async () => gone,
})

it('starts a new storyboard for a script never seen', async () => {
  const r = await findWork(script, storage([]))
  expect(r).toMatchObject({ stored: null, notices: [], storyboard: identity })
  expect(r.storyboard!.id).toMatch(/^[a-z0-9-]{36}$/)
})

it('finds the work again at the same address', async () => {
  const r = await findWork(script, storage([saved]))
  expect(r).toMatchObject({ stored: text, notices: [], storyboard: { id: 's1', ...identity } })
  expect(r.pages.map((p) => p.work)).toEqual(chosen)
})

it('follows a script that was moved', async () => {
  const moved = await at('/b/basic.docx')
  const r = await findWork(moved, storage([saved], true))
  expect(r).toMatchObject({ notices: [], storyboard: { id: 's1', address: '/b/basic.docx' } })
  expect(r.pages.map((p) => p.work)).toEqual(chosen)
})

it('shows every page as it was when the file was renamed', async () => {
  const renamed = { ...(await openScript(writeDocx(basic), 'other name.docx', '/a/other.docx')) }
  const path = renamed.path!
  // The name does change the proposals of a new script
  expect(renamed.proposals).not.toEqual(script.proposals)
  for (const gone of [true, false]) {
    const r = await findWork({ ...renamed, path }, storage([saved], gone))
    expect(r.script.proposals).toEqual(script.proposals)
    expect(r.script.name).toBe('other name.docx')
    expect(r.pages.map((p) => p.work)).toEqual(chosen)
  }
})

it('gives a copy the storyboard of the original, which stays the original’s', async () => {
  const copy = await at('/b/basic.docx')
  const unsure = { ...storage([saved]), gone: () => Promise.reject(new Error()) }
  for (const s of [storage([saved]), unsure]) {
    const r = await findWork(copy, s)
    expect(r.notices).toEqual([{ kind: 'copy', address: script.path }])
    expect(r.storyboard).toMatchObject({ id: 's1', address: script.path })
    expect(r.pages.map((p) => p.work)).toEqual(chosen)
  }
})

it('saves nothing over what it can’t read', async () => {
  const newer = { id: 'n', text: JSON.stringify({ format: 99, address: script.path }) }
  expect(await findWork(script, storage([newer]))).toMatchObject({
    storyboard: null,
    notices: [{ kind: 'newer' }],
  })
  const refused = { ...storage([]), list: () => Promise.reject(new Error()) }
  expect(await findWork(script, refused)).toMatchObject({
    storyboard: null,
    notices: [{ kind: 'unreadable' }],
  })
  const damaged = await findWork(script, storage([{ id: 'd', text: '{' }]))
  expect(damaged.notices).toEqual([{ kind: 'damaged' }])
  expect(damaged.storyboard!.id).not.toBe('d')
  // Another storyboard's damage is no news to a script that has its own
  expect((await findWork(script, storage([{ id: 'd', text: '{' }, saved]))).notices).toEqual([])
})
