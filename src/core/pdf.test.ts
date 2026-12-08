import { describe, expect, it } from 'vitest'
import { writeDocx } from '../../scripts/docx.ts'
import { fixtureScripts } from '../../scripts/fixtures.ts'
import { strings } from '../strings.ts'
import { readDocx } from './docx.ts'
import { DEFAULT_LAYOUT_OPTIONS, proposeChapter } from './layout.ts'
import { word } from './lettering.ts'
import { helvetica } from './metrics.ts'
import { parseScript } from './parse.ts'
import { buildPdf, pdfString, PdfPage } from './pdf.ts'
import type { Chapter } from './script.ts'
import {
  flowParagraphs,
  pageLabel,
  storyboardPdf,
  type StoryboardContent,
  type StoryboardPage,
} from './storyboard.ts'

const chapters = await Promise.all(
  fixtureScripts().map(async (s) => parseScript(await readDocx(writeDocx(s)))),
)

/**
 * Reads back a PDF made by `buildPdf`, checking its structure as a viewer would: the header,
 * the cross-reference table pointing at every object, the stream lengths, the page tree.
 */
function readPdf(bytes: Uint8Array) {
  const s = Array.from(bytes, (c) => String.fromCharCode(c)).join('')
  expect(s.startsWith('%PDF-1.4\n')).toBe(true)
  const tail = /startxref\n(\d+)\n%%EOF\n$/.exec(s)
  expect(tail).not.toBeNull()
  const xref = Number(tail![1])
  const head = /^xref\n0 (\d+)\n0000000000 65535 f \n/.exec(s.slice(xref))
  expect(head).not.toBeNull()
  const size = Number(head![1])
  const objects = new Map<number, string>()
  let at = xref + head![0].length
  for (let i = 1; i < size; i++) {
    const entry = s.slice(at, at + 20)
    expect(entry).toMatch(/^\d{10} 00000 n \n$/)
    const offset = Number(entry.slice(0, 10))
    const start = `${i} 0 obj\n`
    expect(s.slice(offset, offset + start.length)).toBe(start)
    const end = s.indexOf('\nendobj\n', offset)
    objects.set(i, s.slice(offset + start.length, end))
    at += 20
  }
  const trailer = /trailer\n<< \/Size (\d+) \/Root (\d+) 0 R \/Info (\d+) 0 R >>/.exec(s.slice(at))
  expect(Number(trailer![1])).toBe(size)
  const get = (ref: string | number) => objects.get(Number(ref))!
  for (const body of objects.values()) {
    const stream = /^<< \/Length (\d+) >>\nstream\n([\s\S]*)\nendstream$/.exec(body)
    if (stream) expect(stream[2]!.length).toBe(Number(stream[1]))
  }
  const pagesRef = /^<< \/Type \/Catalog \/Pages (\d+) 0 R >>$/.exec(get(trailer![2]!))![1]!
  const tree = /^<< \/Type \/Pages \/Kids \[([^\]]*)\] \/Count (\d+) >>$/.exec(get(pagesRef))!
  const kids = tree[1]!.match(/\d+ 0 R/g) ?? []
  expect(kids.length).toBe(Number(tree[2]))
  const pages = kids.map((ref) => {
    const page = get(ref.split(' ')[0]!)
    const box = /\/MediaBox \[0 0 ([\d.]+) ([\d.]+)\]/.exec(page)!
    const contents = /\/Contents (\d+) 0 R/.exec(page)![1]!
    expect(page).toMatch(/\/F1 \d+ 0 R \/F2 \d+ 0 R \/F3 \d+ 0 R \/F4 \d+ 0 R/)
    const content = /stream\n([\s\S]*)\nendstream$/.exec(get(contents))![1]!
    return { width: Number(box[1]), height: Number(box[2]), content }
  })
  const hex = /\/Title <FEFF([0-9A-F]*)>/.exec(get(trailer![3]!))![1]!
  const title = String.fromCharCode(...(hex.match(/.{4}/g) ?? []).map((h) => parseInt(h, 16)))
  return { pages, title }
}

/**
 * A chapter's pages with their first proposal, as the user would export them untouched. Pages
 * without panels have no layout and are left out.
 */
const firstProposals = (chapter: Chapter): StoryboardPage[] => {
  const proposals = proposeChapter(chapter, DEFAULT_LAYOUT_OPTIONS, 'test')
  return chapter.pages.flatMap((page, i) => {
    const first = proposals[i]!.proposals[0]
    return first ? [{ page, tree: first.tree, margin: 10, gutter: 4, letters: {} }] : []
  })
}

describe('pdfString', () => {
  it('escapes brackets and backslashes', () => {
    expect(pdfString('a (b) \\ c')).toBe('a \\(b\\) \\\\ c')
  })

  it('writes WinAnsi bytes', () => {
    expect(pdfString('è’…–')).toBe('\xE8\x92\x85\x96')
    expect(pdfString('ā\u00a0\t')).toBe('?  ')
  })
})

describe('buildPdf', () => {
  it('writes pages of the given sizes, in order, with the title', () => {
    const a = new PdfPage(210, 297, helvetica)
    a.rect(10, 10, 50, 30, { stroke: [0, 0, 0], fill: [1, 1, 1] })
    a.text('Uno (1)', 20, 20, { bold: true })
    const b = new PdfPage(420, 297, helvetica)
    b.ellipse(100, 100, 20, 10, { stroke: [0, 0, 0], dash: [1, 1] })
    b.polygon(
      [
        [0, 0],
        [10, 0],
        [5, 5],
      ],
      { fill: [0, 0, 0] },
    )
    const pdf = readPdf(buildPdf([a, b], 'Vetrolargo «prova» 🙂'))
    expect(pdf.title).toBe('Vetrolargo «prova» 🙂')
    expect(pdf.pages.map((p) => [p.width, p.height])).toEqual([
      [595.28, 841.89],
      [1190.55, 841.89],
    ])
    expect(pdf.pages[0]!.content).toContain('(Uno \\(1\\)) Tj')
    expect(pdf.pages[0]!.content).toContain('/F2 ')
    expect(pdf.pages[1]!.content).toContain(' c\n')
  })

  it('puts y downwards from the top of the sheet', () => {
    const page = new PdfPage(210, 297, helvetica)
    page.rect(0, 0, 10, 10)
    // A 10 mm square at the top-left: its bottom-left corner is 287 mm up from the bottom
    expect(page.content[0]).toContain(`0.000 ${(287 * (72 / 25.4)).toFixed(3)} 28.346 28.346 re n`)
  })

  it('writes an empty document when there are no pages', () => {
    expect(readPdf(buildPdf([], '')).pages).toEqual([])
  })
})

describe('storyboardPdf', () => {
  const contents: StoryboardContent[] = ['structure', 'text', 'lettering', 'blank']

  it('gives one sheet per page, A4, and twice as wide for a double page', () => {
    for (const chapter of chapters) {
      const pages = firstProposals(chapter)
      for (const content of contents) {
        const pdf = readPdf(storyboardPdf(chapter.title, pages, content, strings.storyboard))
        expect(pdf.title).toBe(chapter.title)
        expect(pdf.pages.length).toBe(chapter.pages.filter((p) => p.panels.length).length)
        pdf.pages.forEach((sheet, i) => {
          const { page } = pages[i]!
          expect([sheet.width, sheet.height]).toEqual([page.double ? 1190.55 : 595.28, 841.89])
          const footer = strings.storyboard.footer(chapter.title, pageLabel(page))
          expect(sheet.content).toContain(`(${pdfString(footer)}) Tj`)
        })
      }
    }
  })

  it('prints what each content asks for', () => {
    const chapter = chapters[0]!
    const pages = firstProposals(chapter)
    const i = pages.findIndex((p) => p.page.panels.some((x) => x.balloons.length))
    const panel = pages[i]!.page.panels.find((x) => x.balloons.length)!
    const sheet = (content: StoryboardContent) =>
      readPdf(storyboardPdf(chapter.title, pages, content, strings.storyboard)).pages[i]!.content
    const firstWord = (text: string) => `(${pdfString(text.split(/\s+/)[0]!)}`
    // Every panel's number in each content
    for (const content of contents)
      pages[i]!.page.panels.forEach((_, k) => expect(sheet(content)).toContain(`(${k + 1}) Tj`))
    expect(sheet('text')).toContain(firstWord(panel.description))
    expect(sheet('lettering')).not.toContain(firstWord(panel.description))
    // Balloons are ellipses (Bézier curves) only in the lettering
    expect(sheet('lettering')).toContain(' c\n')
    expect(sheet('text')).not.toContain(' c\n')
    expect(sheet('blank')).not.toContain(firstWord(panel.description))
  })

  it('names added panels', () => {
    const chapter = chapters[0]!
    const [first] = firstProposals(chapter)
    const page: StoryboardPage = {
      ...first!,
      tree: {
        kind: 'split',
        dir: 'rows',
        children: [first!.tree, { kind: 'leaf', ids: [] }],
        ratios: [0.8, 0.2],
      },
    }
    const sheet = (content: StoryboardContent) =>
      readPdf(storyboardPdf('T', [page], content, strings.storyboard)).pages[0]!.content
    expect(sheet('structure')).toContain(`(${strings.storyboard.added}) Tj`)
    expect(sheet('text')).toContain('(Added ')
  })
})

describe('flowParagraphs', () => {
  const paragraph = 'una frase abbastanza lunga da andare a capo più di una volta'
    .split(' ')
    .map((w) => word(w))

  it('separates paragraphs and keeps the size when they fit', () => {
    const flow = flowParagraphs([paragraph, paragraph], 40, 100, 3, 1.7, helvetica)
    expect(flow.size).toBe(3)
    expect(flow.truncated).toBe(false)
    const starts = flow.lines.filter((l) => l.gap > 0)
    expect(starts.length).toBe(1)
  })

  it('shrinks, then cuts the text with an ellipsis', () => {
    const flow = flowParagraphs([paragraph, paragraph, paragraph], 30, 8, 3, 1.7, helvetica)
    expect(flow.size).toBeCloseTo(1.7, 10)
    expect(flow.truncated).toBe(true)
    const last = flow.lines[flow.lines.length - 1]!.line
    expect(last[last.length - 1]!.text.endsWith('…')).toBe(true)
    const height = flow.lines.reduce((a, l) => a + flow.size * 1.22 + l.gap, 0)
    expect(height).toBeLessThanOrEqual(8)
  })
})
