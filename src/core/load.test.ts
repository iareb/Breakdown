import { describe, expect, it } from 'vitest'
import { writeDocx, writeZip } from '../../scripts/docx.ts'
import { fixtureScripts } from '../../scripts/fixtures.ts'
import { arrangement, DEFAULT_LAYOUT_OPTIONS, proposeChapter } from './layout.ts'
import { chapterCounts, OpenError, openScript, proposeAgain } from './load.ts'

const failure = async (bytes: Uint8Array) => {
  try {
    await openScript(bytes, 'x.docx', null)
  } catch (e) {
    return e instanceof OpenError ? e.code : e
  }
  return 'opened'
}

describe('openScript', () => {
  it('opens every generated script with its expected numbers and a proposal per page', async () => {
    for (const script of fixtureScripts()) {
      const { expected } = script
      const open = await openScript(writeDocx(script), expected.file, `C:/scripts/${expected.file}`)
      expect(open.name).toBe(expected.file)
      expect(open.path).toBe(`C:/scripts/${expected.file}`)
      expect(open.chapter.title).toBe(expected.title)
      expect(chapterCounts(open.chapter)).toEqual({
        pages: expected.totals.pages,
        panels: expected.totals.panels,
        balloons: expected.totals.balloons,
        warnings: expected.warnings.length,
      })
      expect(open.proposals.length).toBe(open.chapter.pages.length)
      // The file name seeds the proposals, so the same file always gets the same ones
      expect(open.proposals).toEqual(
        proposeChapter(open.chapter, DEFAULT_LAYOUT_OPTIONS, expected.file),
      )
    }
  })

  it('says why a file is not a script', async () => {
    expect(await failure(new TextEncoder().encode('just some text'))).toBe('not-zip')
    expect(await failure(writeZip([['notes.txt', 'hello']]))).toBe('not-docx')
    const [basic] = fixtureScripts()
    const bytes = writeDocx(basic!)
    expect(await failure(bytes.slice(0, bytes.length / 2))).toBe('damaged')
  })

  it('refuses a Word document without pages', async () => {
    const letter = {
      title: 'A letter',
      paragraphs: [
        { style: '' as const, runs: [{ text: 'Dear reader,', flags: '' }] },
        { style: '' as const, runs: [{ text: 'this is not a comic script.', flags: '' }] },
      ],
    }
    expect(await failure(writeDocx(letter))).toBe('no-pages')
  })
})

describe('proposeAgain', () => {
  it('gives what opening with the new options gives, on the same chapter', async () => {
    const options = { ...DEFAULT_LAYOUT_OPTIONS, margin: 18, gutter: 8, useShots: false }
    for (const s of fixtureScripts()) {
      const open = await openScript(writeDocx(s), s.expected.file, null)
      const again = proposeAgain(open, [], options)
      const fresh = await openScript(writeDocx(s), s.expected.file, null, options)
      expect(again.script).toEqual(fresh)
      expect(again.script.chapter).toBe(open.chapter)
      expect(again.selected).toEqual(open.chapter.pages.map(() => 0))
    }
  })

  it('keeps the arrangement the user chose, as long as it is still proposed', async () => {
    const s = fixtureScripts()[3]!
    const open = await openScript(writeDocx(s), s.expected.file, null)
    const selected = open.proposals.map((p) => Math.min(3, p.proposals.length - 1))
    const { script, selected: kept } = proposeAgain(open, selected, {
      ...DEFAULT_LAYOUT_OPTIONS,
      margin: 20,
      gutter: 9,
    })
    let same = 0
    kept.forEach((k, i) => {
      const before = arrangement(open.proposals[i]!.proposals[selected[i]!]!.tree)
      const all = script.proposals[i]!.proposals.map((p) => arrangement(p.tree))
      if (all.includes(before)) {
        same++
        expect(all[k]).toBe(before)
      } else expect(k).toBe(0)
    })
    expect(same).toBeGreaterThan(5)
    // The order did change somewhere, or this would prove nothing
    expect(kept).not.toEqual(selected)
  })
})
