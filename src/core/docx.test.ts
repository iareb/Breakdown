import { describe, expect, it } from 'vitest'
import { writeDocx, writeZip, type Run } from '../../scripts/docx.ts'
import { fixtureScripts } from '../../scripts/fixtures.ts'
import { readDocx, type DocxBlock, type DocxParagraph, type DocxRun } from './docx.ts'

const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main'
const W_STRICT = 'http://purl.oclc.org/ooxml/wordprocessingml/main'
const MC = 'http://schemas.openxmlformats.org/markup-compatibility/2006'

const STYLE_NAMES: Record<string, string> = {
  '': '',
  Heading1: 'heading 1',
  ComicsPanel: 'Comics Panel',
  ComicsDialogue: 'Comics Dialogue',
  ComicsDescription: 'Comics Description',
}

/** What the reader should give for the runs the generator wrote: same emphasis joined. */
function joined(runs: Run[]): DocxRun[] {
  const out: DocxRun[] = []
  for (const r of runs) {
    const run = {
      text: r.text,
      bold: r.flags.includes('b'),
      italic: r.flags.includes('i'),
      underline: r.flags.includes('u'),
    }
    const last = out[out.length - 1]
    if (
      last &&
      last.bold === run.bold &&
      last.italic === run.italic &&
      last.underline === run.underline
    )
      last.text += run.text
    else if (run.text) out.push(run)
  }
  return out
}

const paragraphs = (blocks: DocxBlock[]) =>
  blocks.filter((b): b is DocxParagraph => b.kind === 'paragraph')

const textOf = (p: DocxParagraph) => p.runs.map((r) => r.text).join('')

/** A DOCX with the given body, for the cases the generated scripts don't have. */
function docx(
  body: string,
  opts: { ns?: string; main?: string; styles?: string; rels?: boolean } = {},
): Uint8Array {
  const ns = opts.ns ?? W
  const main = opts.main ?? 'word/document.xml'
  const parts: [string, string][] = [
    [main, `<w:document xmlns:w="${ns}" xmlns:mc="${MC}"><w:body>${body}</w:body></w:document>`],
  ]
  if (opts.rels !== false) {
    parts.push([
      '_rels/.rels',
      `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
        `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="/${main}"/>` +
        `</Relationships>`,
    ])
  }
  if (opts.styles !== undefined) {
    const slash = main.lastIndexOf('/')
    parts.push([
      `${main.slice(0, slash)}/_rels/${main.slice(slash + 1)}.rels`,
      `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
        `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="../styles/s.xml"/>` +
        `</Relationships>`,
    ])
    parts.push(['styles/s.xml', `<w:styles xmlns:w="${ns}">${opts.styles}</w:styles>`])
  }
  return writeZip(parts)
}

const run = (text: string, props = '') => `<w:r><w:rPr>${props}</w:rPr><w:t>${text}</w:t></w:r>`
const plain = (text: string): DocxRun => ({ text, bold: false, italic: false, underline: false })
const bold = (text: string): DocxRun => ({ ...plain(text), bold: true })

describe('readDocx on the generated scripts', () => {
  for (const script of fixtureScripts()) {
    it(`reads every paragraph of ${script.expected.file}`, async () => {
      const blocks = await readDocx(writeDocx(script))
      expect(blocks).toEqual(
        script.paragraphs.map((p) => ({
          kind: 'paragraph',
          style: p.style,
          styleName: STYLE_NAMES[p.style],
          runs: joined(p.runs),
        })),
      )
    })
  }

  it('joins the bold "Pannello N:" however Word split it', async () => {
    const [basic] = fixtureScripts()
    const panels = paragraphs(await readDocx(writeDocx(basic))).filter(
      (p) => p.style === 'ComicsPanel' && textOf(p).startsWith('Pannello'),
    )
    expect(panels).toHaveLength(basic.expected.totals.panels)
    for (const p of panels) expect(p.runs[0]).toMatchObject({ bold: true })
    for (const p of panels) expect(p.runs[0].text).toMatch(/^Pannello \d+/)
    // Some were written in two or three bold runs: the reader gives one
    const written = basic.paragraphs.filter((p) => p.style === 'ComicsPanel')
    expect(written.some((p) => p.runs.length > 1 && p.runs[1].flags === 'b')).toBe(true)
  })

  it('keeps tabs, line breaks and the title and author lines', async () => {
    const [basic] = fixtureScripts()
    const read = paragraphs(await readDocx(writeDocx(basic)))
    expect(read[0]).toMatchObject({ style: '', styleName: '' })
    expect(textOf(read[0])).toBe(basic.expected.title)
    expect(textOf(read[1])).toBe(basic.expected.author)
    expect(read.some((p) => /^[^:\t]+:\t/.test(textOf(p)))).toBe(true)
    expect(read.some((p) => textOf(p).includes('\n'))).toBe(true)
  })
})

describe('readDocx on unusual documents', () => {
  it('leaves out deleted text and keeps inserted, linked and field text', async () => {
    const blocks = await readDocx(
      docx(
        `<w:p>${run('a')}<w:del>${run('gone')}</w:del><w:moveFrom>${run('moved')}</w:moveFrom>` +
          `<w:ins>${run('b')}</w:ins><w:hyperlink>${run('c')}</w:hyperlink>` +
          `<w:fldSimple><w:r><w:instrText>PAGE</w:instrText><w:t>d</w:t></w:r></w:fldSimple>` +
          `<w:sdt><w:sdtPr><w:alias w:val="x"/></w:sdtPr><w:sdtContent>${run('e')}</w:sdtContent></w:sdt>` +
          `<w:r><w:delText>gone</w:delText></w:r></w:p>`,
      ),
    )
    expect(blocks).toEqual([
      { kind: 'paragraph', style: '', styleName: '', runs: [plain('abcde')] },
    ])
  })

  it('reads emphasis switched off, and underline set to none', async () => {
    const blocks = paragraphs(
      await readDocx(
        docx(
          `<w:p>${run('1', '<w:b w:val="0"/>')}${run('2', '<w:b w:val="false"/><w:i w:val="off"/>')}` +
            `${run('3', '<w:u w:val="none"/>')}${run('4', '<w:b w:val="1"/><w:i w:val="true"/><w:u w:val="double"/>')}</w:p>`,
        ),
      ),
    )
    expect(blocks[0].runs).toEqual([
      plain('123'),
      { text: '4', bold: true, italic: true, underline: true },
    ])
  })

  it('takes emphasis from character styles, unless the run overrides it', async () => {
    const styles =
      `<w:style w:type="character" w:styleId="Base"><w:name w:val="Base"/><w:rPr><w:i/></w:rPr></w:style>` +
      `<w:style w:type="character" w:styleId="Strong"><w:name w:val="Strong"/><w:basedOn w:val="Base"/><w:rPr><w:b/></w:rPr></w:style>` +
      `<w:style w:type="character" w:styleId="Loop"><w:name w:val="Loop"/><w:basedOn w:val="Loop"/></w:style>` +
      `<w:style w:type="paragraph" w:styleId="Titolo1"><w:name w:val="heading 1"/><w:rPr><w:b/></w:rPr></w:style>`
    const blocks = paragraphs(
      await readDocx(
        docx(
          `<w:p><w:pPr><w:pStyle w:val="Titolo1"/></w:pPr>${run('a')}${run('b', '<w:rStyle w:val="Strong"/>')}` +
            `${run('c', '<w:rStyle w:val="Strong"/><w:b w:val="0"/>')}${run('d', '<w:rStyle w:val="Loop"/>')}</w:p>`,
          { styles },
        ),
      ),
    )
    // A paragraph style's own bold is not emphasis: it would make every heading bold
    expect(blocks[0]).toMatchObject({ style: 'Titolo1', styleName: 'heading 1' })
    expect(blocks[0].runs).toEqual([
      plain('a'),
      { text: 'b', bold: true, italic: true, underline: false },
      { text: 'c', bold: false, italic: true, underline: false },
      plain('d'),
    ])
  })

  it('reads a text box once, after the text of its run', async () => {
    const box = (word: string) => `<w:txbxContent><w:p>${run(word)}</w:p></w:txbxContent>`
    const blocks = paragraphs(
      await readDocx(
        docx(
          `<w:p><w:r><w:t>before </w:t><mc:AlternateContent><mc:Choice Requires="wps">${box('box')}</mc:Choice>` +
            `<mc:Fallback><w:pict>${box('box')}</w:pict></mc:Fallback></mc:AlternateContent></w:r>${run(' after')}</w:p>`,
        ),
      ),
    )
    expect(textOf(blocks[0])).toBe('before box after')
  })

  it('reads paragraphs in content controls and keeps tables as text, in order', async () => {
    const cell = (...ps: string[]) =>
      `<w:tc>${ps.map((p) => `<w:p>${run(p)}</w:p>`).join('')}</w:tc>`
    const blocks = await readDocx(
      docx(
        `<w:p>${run('one')}</w:p>` +
          `<w:sdt><w:sdtPr/><w:sdtContent><w:p>${run('two')}</w:p></w:sdtContent></w:sdt>` +
          `<w:tbl><w:tblPr/><w:tblGrid/><w:tr>${cell('a', 'b')}${cell('c')}</w:tr><w:tr>${cell('d')}<w:tc><w:tbl><w:tr>${cell('e')}${cell('f')}</w:tr></w:tbl></w:tc></w:tr></w:tbl>` +
          `<w:p>${run('three')}</w:p><w:sectPr><w:p>${run('no')}</w:p></w:sectPr>`,
      ),
    )
    expect(blocks).toEqual([
      { kind: 'paragraph', style: '', styleName: '', runs: [plain('one')] },
      { kind: 'paragraph', style: '', styleName: '', runs: [plain('two')] },
      {
        kind: 'table',
        rows: [
          ['a\nb', 'c'],
          ['d', 'e\tf'],
        ],
      },
      { kind: 'paragraph', style: '', styleName: '', runs: [plain('three')] },
    ])
  })

  it('finds the document through its relationships, in either namespace', async () => {
    for (const ns of [W, W_STRICT]) {
      const blocks = paragraphs(
        await readDocx(
          docx(`<w:p><w:pPr><w:pStyle w:val="P"/></w:pPr>${run('x', '<w:b/>')}</w:p>`, {
            ns,
            main: 'content/main.xml',
            styles: `<w:style w:type="paragraph" w:styleId="P"><w:name w:val="Comics Panel"/></w:style>`,
          }),
        ),
      )
      expect(blocks).toEqual([
        { kind: 'paragraph', style: 'P', styleName: 'Comics Panel', runs: [bold('x')] },
      ])
    }
  })

  it('reads a document with no relationships and no styles', async () => {
    const blocks = await readDocx(
      docx(`<w:p><w:pPr><w:pStyle w:val="X"/></w:pPr></w:p>`, { rels: false }),
    )
    expect(blocks).toEqual([{ kind: 'paragraph', style: 'X', styleName: '', runs: [] }])
  })

  it.each([
    ['a text file', new TextEncoder().encode('PAGINA 1'), 'not-zip'],
    [
      'an old .doc',
      new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, 0, 0]),
      'old-or-protected',
    ],
    ['a ZIP without a document', writeZip([['a.txt', 'x']]), 'not-docx'],
    ['a ZIP with another kind of XML', writeZip([['word/document.xml', '<x/>']]), 'not-docx'],
    [
      'broken XML',
      writeZip([['word/document.xml', `<w:document xmlns:w="${W}"><w:body>`]]),
      'damaged',
    ],
  ])('refuses %s', async (_, bytes, code) => {
    await expect(readDocx(bytes)).rejects.toMatchObject({ name: 'DocxError', code })
  })
})
