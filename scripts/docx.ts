// Writes DOCX files in the author's script format, for tests. A DOCX is a ZIP archive of XML
// files; this writes the few parts Word needs, with the same paragraph styles and run quirks
// as the real scripts (see fixtures/README.md). Output is byte-for-byte the same on every run.

import { crc32, deflateRawSync } from 'node:zlib'

/** The paragraph styles of the real scripts, by style id. `''` is a paragraph without a style. */
export type Style = '' | 'Heading1' | 'ComicsPanel' | 'ComicsDialogue' | 'ComicsDescription'

/**
 * A run: text with the same formatting. `flags` holds `b` (bold), `i` (italic), `u` (underline).
 * In the text, `\t` becomes a tab and `\n` a line break, as Word stores them.
 */
export type Run = { text: string; flags: string }

export type Paragraph = {
  style: Style
  runs: Run[]
  /** Word marks where it last broke the page with an empty element at the start of the paragraph. */
  pageBreakMark?: boolean
}

export type Script = { title: string; paragraphs: Paragraph[] }

const NS_W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main'
const NS_R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'

function escapeXml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function runXml(run: Run, pageBreakMark: boolean): string {
  const props =
    (run.flags.includes('b') ? '<w:b/><w:bCs/>' : '') +
    (run.flags.includes('i') ? '<w:i/><w:iCs/>' : '') +
    (run.flags.includes('u') ? '<w:u w:val="single"/>' : '')
  const parts = run.text.split(/(\t|\n)/).filter((p) => p !== '')
  const content = parts
    .map((p) =>
      p === '\t'
        ? '<w:tab/>'
        : p === '\n'
          ? '<w:br/>'
          : `<w:t xml:space="preserve">${escapeXml(p)}</w:t>`,
    )
    .join('')
  return `<w:r>${props ? `<w:rPr>${props}</w:rPr>` : ''}${pageBreakMark ? '<w:lastRenderedPageBreak/>' : ''}${content}</w:r>`
}

function paragraphXml(p: Paragraph): string {
  const pPr = p.style ? `<w:pPr><w:pStyle w:val="${p.style}"/></w:pPr>` : ''
  const runs = p.runs.map((r, i) => runXml(r, i === 0 && !!p.pageBreakMark)).join('')
  return `<w:p>${pPr}${runs}</w:p>`
}

function documentXml(script: Script): string {
  return (
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n` +
    `<w:document xmlns:w="${NS_W}" xmlns:r="${NS_R}"><w:body>` +
    script.paragraphs.map(paragraphXml).join('') +
    // US Letter with 1 inch margins, as in the real scripts
    `<w:sectPr><w:pgSz w:w="12240" w:h="15840"/>` +
    `<w:pgMar w:top="1440" w:right="1800" w:bottom="1440" w:left="1800" w:header="720" w:footer="720" w:gutter="0"/>` +
    `</w:sectPr></w:body></w:document>`
  )
}

// The styles as the real scripts define them, without their list numbering
const STYLES_XML =
  `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n` +
  `<w:styles xmlns:w="${NS_W}">` +
  `<w:docDefaults><w:rPrDefault><w:rPr><w:sz w:val="20"/><w:szCs w:val="20"/><w:lang w:val="it-IT"/></w:rPr></w:rPrDefault></w:docDefaults>` +
  `<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/>` +
  `<w:rPr><w:rFonts w:ascii="Verdana" w:hAnsi="Verdana"/></w:rPr></w:style>` +
  `<w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/>` +
  `<w:pPr><w:keepNext/><w:spacing w:before="240" w:after="60"/><w:outlineLvl w:val="0"/></w:pPr>` +
  `<w:rPr><w:b/><w:kern w:val="32"/><w:sz w:val="32"/><w:szCs w:val="32"/><w:u w:val="single"/></w:rPr></w:style>` +
  `<w:style w:type="paragraph" w:customStyle="1" w:styleId="ComicsDialogue"><w:name w:val="Comics Dialogue"/><w:basedOn w:val="Normal"/><w:qFormat/>` +
  `<w:pPr><w:ind w:left="720"/><w:spacing w:after="120"/></w:pPr></w:style>` +
  `<w:style w:type="paragraph" w:customStyle="1" w:styleId="ComicsPanel"><w:name w:val="Comics Panel"/><w:basedOn w:val="Normal"/><w:next w:val="ComicsDialogue"/><w:qFormat/>` +
  `<w:pPr><w:spacing w:before="280" w:after="120"/><w:jc w:val="both"/></w:pPr></w:style>` +
  `<w:style w:type="paragraph" w:customStyle="1" w:styleId="ComicsDescription"><w:name w:val="Comics Description"/><w:basedOn w:val="Normal"/><w:qFormat/>` +
  `<w:pPr><w:spacing w:after="120"/><w:jc w:val="both"/></w:pPr></w:style>` +
  `</w:styles>`

const CONTENT_TYPES_XML =
  `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n` +
  `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
  `<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>` +
  `<Default Extension="xml" ContentType="application/xml"/>` +
  `<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>` +
  `<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>` +
  `<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>` +
  `</Types>`

const ROOT_RELS_XML =
  `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n` +
  `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
  `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>` +
  `<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>` +
  `</Relationships>`

const DOCUMENT_RELS_XML =
  `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n` +
  `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
  `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>` +
  `</Relationships>`

function coreXml(title: string): string {
  return (
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n` +
    `<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" ` +
    `xmlns:dc="http://purl.org/dc/elements/1.1/">` +
    `<dc:title>${escapeXml(title)}</dc:title><dc:creator>Breakdown test fixtures</dc:creator>` +
    `</cp:coreProperties>`
  )
}

/** The DOCX file of a script. */
export function writeDocx(script: Script): Uint8Array {
  return writeZip([
    ['[Content_Types].xml', CONTENT_TYPES_XML],
    ['_rels/.rels', ROOT_RELS_XML],
    ['word/document.xml', documentXml(script)],
    ['word/_rels/document.xml.rels', DOCUMENT_RELS_XML],
    ['word/styles.xml', STYLES_XML],
    ['docProps/core.xml', coreXml(script.title)],
  ])
}

/**
 * A ZIP archive with deflated entries (also used by tests to build odd DOCX files). Every entry is dated 1 January 1980, the earliest date
 * ZIP can store, so the same input always gives the same bytes.
 */
export function writeZip(entries: [name: string, content: string][]): Uint8Array {
  const DOS_DATE = (0 << 9) | (1 << 5) | 1
  const local: Buffer[] = []
  const central: Buffer[] = []
  let offset = 0
  for (const [name, content] of entries) {
    const nameBytes = Buffer.from(name, 'utf8')
    const data = Buffer.from(content, 'utf8')
    const packed = deflateRawSync(data, { level: 9 })
    const crc = crc32(data)

    const header = Buffer.alloc(30)
    header.writeUInt32LE(0x04034b50, 0)
    header.writeUInt16LE(20, 4) // version needed: 2.0
    header.writeUInt16LE(0, 6) // flags
    header.writeUInt16LE(8, 8) // deflate
    header.writeUInt16LE(0, 10) // time
    header.writeUInt16LE(DOS_DATE, 12)
    header.writeUInt32LE(crc, 14)
    header.writeUInt32LE(packed.length, 18)
    header.writeUInt32LE(data.length, 22)
    header.writeUInt16LE(nameBytes.length, 26)
    header.writeUInt16LE(0, 28) // extra field length
    local.push(header, nameBytes, packed)

    const entry = Buffer.alloc(46)
    entry.writeUInt32LE(0x02014b50, 0)
    entry.writeUInt16LE(20, 4) // version made by
    entry.writeUInt16LE(20, 6) // version needed
    entry.writeUInt16LE(0, 8)
    entry.writeUInt16LE(8, 10)
    entry.writeUInt16LE(0, 12)
    entry.writeUInt16LE(DOS_DATE, 14)
    entry.writeUInt32LE(crc, 16)
    entry.writeUInt32LE(packed.length, 20)
    entry.writeUInt32LE(data.length, 24)
    entry.writeUInt16LE(nameBytes.length, 28)
    // extra length, comment length, disk, internal and external attributes: all zero
    entry.writeUInt32LE(offset, 42)
    central.push(entry, nameBytes)

    offset += header.length + nameBytes.length + packed.length
  }
  const centralSize = central.reduce((n, b) => n + b.length, 0)
  const end = Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50, 0)
  end.writeUInt16LE(entries.length, 8)
  end.writeUInt16LE(entries.length, 10)
  end.writeUInt32LE(centralSize, 12)
  end.writeUInt32LE(offset, 16)
  return Buffer.concat([...local, ...central, end])
}
