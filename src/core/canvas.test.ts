import { describe, expect, it } from 'vitest'
import { writeDocx } from '../../scripts/docx.ts'
import { fixtureScripts } from '../../scripts/fixtures.ts'
import { strings } from '../strings.ts'
import { Recorder, replay } from './canvas.ts'
import { openScript } from './load.ts'
import { helvetica } from './metrics.ts'
import { PdfPage } from './pdf.ts'
import {
  drawPage,
  pageShapes,
  sheetSize,
  type StoryboardContent,
  type StoryboardPage,
} from './storyboard.ts'

const scripts = await Promise.all(
  fixtureScripts().map((s) => openScript(writeDocx(s), s.expected.file, null)),
)

const contents: StoryboardContent[] = ['structure', 'text', 'lettering', 'blank']

describe('Recorder', () => {
  it('keeps where an aligned text starts and how wide it is', () => {
    const r = new Recorder(helvetica)
    r.text('Hello', 50, 20, { size: 10, align: 'center' })
    r.text('Hello', 50, 30, { size: 10, align: 'right' })
    r.segments(
      [
        { text: 'a ', bold: false },
        { text: 'b', bold: true },
      ],
      10,
      40,
      3,
    )
    const [center, right, a, b] = r.shapes as Extract<(typeof r.shapes)[number], { kind: 'text' }>[]
    expect(center!.width).toBeCloseTo(22.78, 10)
    expect(center!.x).toBeCloseTo(50 - 22.78 / 2, 10)
    expect(right!.x).toBeCloseTo(50 - 22.78, 10)
    expect(a!.x).toBe(10)
    expect(b!.x).toBeCloseTo(10 + helvetica('a ', false, 3), 10)
    expect(b!.bold).toBe(true)
  })
})

describe('pageShapes', () => {
  it('draws on the screen exactly what the PDF prints, on every page in every content', () => {
    let sheets = 0
    for (const script of scripts) {
      script.chapter.pages.forEach((page, i) => {
        const first = script.proposals[i]!.proposals[0]
        if (!first) return
        const sp: StoryboardPage = { page, tree: first.tree, margin: 10, gutter: 4, letters: {} }
        const { w, h } = sheetSize(page)
        for (const content of contents) {
          const direct = new PdfPage(w, h, helvetica)
          drawPage(direct, sp, content, strings.storyboard, null, helvetica)
          const again = new PdfPage(w, h, helvetica)
          replay(pageShapes(sp, content, strings.storyboard), again)
          expect(again.content).toEqual(direct.content)
          sheets++
        }
      })
    }
    expect(sheets).toBe(4 * 33)
  })
})
