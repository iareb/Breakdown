import { describe, expect, it } from 'vitest'
import { writeDocx, writeZip } from '../../scripts/docx.ts'
import { fixtureScripts } from '../../scripts/fixtures.ts'
import { DEFAULT_LAYOUT_OPTIONS, proposeChapter } from './layout.ts'
import { chapterCounts, OpenError, openScript } from './load.ts'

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
