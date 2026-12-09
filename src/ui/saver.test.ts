import { expect, it } from 'vitest'
import { Saver, type SaveState } from './saver.ts'

/** A disk that writes when told to, and can refuse. */
function setup(stored = '') {
  const written: string[] = []
  const states: SaveState[] = []
  let waiting: (() => void)[] = []
  const disk = { refuse: false, slow: false }
  const write = async (text: string) => {
    if (disk.slow) await new Promise<void>((r) => waiting.push(r))
    if (disk.refuse) throw new Error('full')
    written.push(text)
  }
  const go = () => {
    waiting.forEach((r) => r())
    waiting = []
  }
  return { saver: new Saver(stored, write, (s) => states.push(s)), written, states, disk, go }
}

it('writes a change, and not the same text again', async () => {
  const { saver, written, states } = setup()
  saver.save('a')
  expect(await saver.flush()).toBe(true)
  saver.save('a')
  await saver.flush()
  expect(written).toEqual(['a'])
  expect(states).toEqual(['saved'])
})

it('writes nothing when nothing changed', async () => {
  const { saver, written } = setup('a')
  saver.save('a')
  expect(await saver.flush()).toBe(true)
  expect(written).toEqual([])
})

it('writes one at a time, then only the latest', async () => {
  const { saver, written, disk, go } = setup()
  disk.slow = true
  saver.save('a')
  saver.save('b')
  saver.save('c')
  const done = saver.flush()
  expect(written).toEqual([])
  disk.slow = false
  go()
  expect(await done).toBe(true)
  expect(written).toEqual(['a', 'c'])
})

it('writes again when the text goes back to what the file held before the write', async () => {
  const { saver, written, disk, go } = setup('a')
  disk.slow = true
  saver.save('b')
  saver.save('a')
  disk.slow = false
  go()
  expect(await saver.flush()).toBe(true)
  expect(written).toEqual(['b', 'a'])
})

it('says when it fails, and tries again', async () => {
  const { saver, written, states, disk } = setup('a')
  disk.refuse = true
  saver.save('b')
  expect(await saver.flush()).toBe(false)
  expect(states).toEqual(['failed'])
  disk.refuse = false
  expect(await saver.flush()).toBe(true)
  expect(written).toEqual(['b'])
  expect(states).toEqual(['failed', 'saved'])
})
