// Reads a DOCX script into its paragraphs: each with its Word style and its text in runs of bold,
// italic and underline. Word splits text into runs at random (an edit, a spell check, a pasted
// word), so runs with the same emphasis are joined here: "Pannello 2:" stored as `Pannello `,
// `2`, `:` comes out as one bold run. Recognizing pages, panels and balloons is the parser's job.

import { attribute, decodeXml, elements, parseXml, XmlError, type XmlElement } from './xml.ts'
import { listZip, readZipEntry, ZipError, type ZipEntry } from './zip.ts'

export type DocxRun = { text: string; bold: boolean; italic: boolean; underline: boolean }

export type DocxParagraph = {
  kind: 'paragraph'
  /** The style id (`ComicsPanel`, `Heading1`…), `''` when the paragraph sets none. */
  style: string
  /** The style's name (`Comics Panel`, `heading 1`…). Stable where ids are translated. */
  styleName: string
  /** Never empty strings; tabs are `\t`, line breaks `\n`. */
  runs: DocxRun[]
}

/** A table, kept as text so nothing in it is lost. Not part of the script format. */
export type DocxTable = { kind: 'table'; rows: string[][] }

export type DocxBlock = DocxParagraph | DocxTable

export type DocxErrorCode =
  /** Not a ZIP archive, so not a DOCX. */
  | 'not-zip'
  /** A Word 97–2003 `.doc`, or a DOCX protected by a password. */
  | 'old-or-protected'
  /** A ZIP archive without a Word document in it. */
  | 'not-docx'
  /** A DOCX that can't be read: damaged, or using something Breakdown doesn't support. */
  | 'damaged'

export class DocxError extends Error {
  readonly code: DocxErrorCode

  constructor(code: DocxErrorCode, message: string) {
    super(message)
    this.name = 'DocxError'
    this.code = code
  }
}

/** Both flavours of WordprocessingML: Transitional, what Word saves, and Strict. */
const W_NAMESPACES = new Set([
  'http://schemas.openxmlformats.org/wordprocessingml/2006/main',
  'http://purl.oclc.org/ooxml/wordprocessingml/main',
])
const MC = 'http://schemas.openxmlformats.org/markup-compatibility/2006'

const isW = (e: XmlElement, name: string) => e.name === name && W_NAMESPACES.has(e.ns)

/** `w:val` of an element, in whichever namespace the element itself is. */
const val = (e: XmlElement) => attribute(e, e.ns, 'val')

const child = (e: XmlElement, name: string) => elements(e).find((c) => isW(c, name))

/** Elements whose content is not part of the text: deleted text, and copies for old readers. */
function skipped(e: XmlElement): boolean {
  if (e.ns === MC) return e.name === 'Fallback'
  if (!W_NAMESPACES.has(e.ns)) return false
  return ['del', 'moveFrom', 'pPr', 'rPr', 'sectPr', 'sdtPr', 'sdtEndPr', 'tblPr'].includes(e.name)
}

type Emphasis = { bold?: boolean; italic?: boolean; underline?: boolean }

/** Bold, italic and underline set in a run's (or a style's) properties; unset ones are absent. */
function emphasis(rPr: XmlElement | undefined): Emphasis {
  const out: Emphasis = {}
  if (!rPr) return out
  const on = (name: string, off: string[]) => {
    const e = child(rPr, name)
    if (!e) return undefined
    const v = val(e)
    return v === null || !off.includes(v.toLowerCase())
  }
  const toggle = ['0', 'false', 'off']
  const bold = on('b', toggle)
  const italic = on('i', toggle)
  const underline = on('u', ['none'])
  if (bold !== undefined) out.bold = bold
  if (italic !== undefined) out.italic = italic
  if (underline !== undefined) out.underline = underline
  return out
}

type Style = { name: string; basedOn: string | null; emphasis: Emphasis }

function readStyles(root: XmlElement | null): Map<string, Style> {
  const styles = new Map<string, Style>()
  if (!root) return styles
  for (const s of elements(root)) {
    if (!isW(s, 'style')) continue
    const id = attribute(s, s.ns, 'styleId')
    if (id === null) continue
    const name = child(s, 'name')
    const basedOn = child(s, 'basedOn')
    styles.set(id, {
      name: (name && val(name)) ?? '',
      basedOn: basedOn ? val(basedOn) : null,
      emphasis: emphasis(child(s, 'rPr')),
    })
  }
  return styles
}

/** A character style's emphasis, with what it inherits. */
function styleEmphasis(styles: Map<string, Style>, id: string | null): Emphasis {
  const out: Emphasis = {}
  const seen = new Set<string>()
  for (let s = id; s !== null && !seen.has(s);) {
    seen.add(s)
    const style = styles.get(s)
    if (!style) break
    out.bold ??= style.emphasis.bold
    out.italic ??= style.emphasis.italic
    out.underline ??= style.emphasis.underline
    s = style.basedOn
  }
  return out
}

class Reader {
  private readonly styles: Map<string, Style>

  constructor(styles: Map<string, Style>) {
    this.styles = styles
  }

  /** The blocks inside a container (the body, a table cell, a content control…). */
  blocks(container: XmlElement, out: DocxBlock[] = []): DocxBlock[] {
    for (const e of elements(container)) {
      if (skipped(e)) continue
      if (isW(e, 'p')) out.push(this.paragraph(e))
      else if (isW(e, 'tbl')) out.push(this.table(e))
      else this.blocks(e, out)
    }
    return out
  }

  paragraph(p: XmlElement): DocxParagraph {
    const pPr = child(p, 'pPr')
    const pStyle = pPr && child(pPr, 'pStyle')
    const style = (pStyle && val(pStyle)) ?? ''
    const runs: DocxRun[] = []
    this.runs(p, runs)
    return { kind: 'paragraph', style, styleName: this.styles.get(style)?.name ?? '', runs }
  }

  /** Every run in a paragraph, at any depth: in links, fields, insertions, content controls. */
  private runs(container: XmlElement, out: DocxRun[]) {
    for (const e of elements(container)) {
      if (skipped(e)) continue
      if (isW(e, 'r')) this.run(e, out)
      else this.runs(e, out)
    }
  }

  private run(r: XmlElement, out: DocxRun[]) {
    const rPr = child(r, 'rPr')
    const direct = emphasis(rPr)
    const rStyle = rPr && child(rPr, 'rStyle')
    const inherited = styleEmphasis(this.styles, rStyle ? val(rStyle) : null)
    const bold = direct.bold ?? inherited.bold ?? false
    const italic = direct.italic ?? inherited.italic ?? false
    const underline = direct.underline ?? inherited.underline ?? false

    let text = ''
    const nested: DocxRun[] = []
    for (const e of elements(r)) {
      if (skipped(e)) continue
      if (!W_NAMESPACES.has(e.ns)) {
        // A drawing or text box: its paragraphs' text follows the run's own
        this.runs(e, nested)
        continue
      }
      switch (e.name) {
        case 't':
          text += e.children.filter((c) => typeof c === 'string').join('')
          break
        case 'tab':
        case 'ptab':
          text += '\t'
          break
        case 'br':
        case 'cr':
          text += '\n'
          break
        case 'noBreakHyphen':
          text += '-'
          break
        default:
          this.runs(e, nested)
      }
    }
    push(out, { text, bold, italic, underline })
    for (const n of nested) push(out, n)
  }

  table(tbl: XmlElement): DocxTable {
    const rows: string[][] = []
    for (const tr of descendants(tbl, 'tr', 'tbl')) {
      rows.push(descendants(tr, 'tc', 'tbl').map((tc) => blocksText(this.blocks(tc))))
    }
    return { kind: 'table', rows }
  }
}

/** Adds a run, joining it to the previous one when the emphasis is the same. */
function push(out: DocxRun[], run: DocxRun) {
  if (run.text === '') return
  const last = out[out.length - 1]
  if (
    last &&
    last.bold === run.bold &&
    last.italic === run.italic &&
    last.underline === run.underline
  )
    last.text += run.text
  else out.push({ ...run })
}

/** The `name` elements under `e`, not looking inside them or inside `stop` elements. */
function descendants(e: XmlElement, name: string, stop: string): XmlElement[] {
  const out: XmlElement[] = []
  for (const c of elements(e)) {
    if (skipped(c) || isW(c, stop)) continue
    if (isW(c, name)) out.push(c)
    else out.push(...descendants(c, name, stop))
  }
  return out
}

function blocksText(blocks: DocxBlock[]): string {
  return blocks
    .map((b) =>
      b.kind === 'paragraph'
        ? b.runs.map((r) => r.text).join('')
        : b.rows.map((row) => row.join('\t')).join('\n'),
    )
    .join('\n')
}

/** Resolves a relationship's target against the folder of the part that points to it. */
function resolvePart(sourcePart: string, target: string): string {
  const base = target.startsWith('/') ? [] : sourcePart.split('/').slice(0, -1)
  for (const segment of target.split('/')) {
    if (segment === '..') base.pop()
    else if (segment !== '.' && segment !== '') base.push(segment)
  }
  return base.join('/')
}

type Archive = { bytes: Uint8Array; entries: Map<string, ZipEntry> }

async function readPart(archive: Archive, name: string): Promise<XmlElement | null> {
  // Part names are case-insensitive in OOXML
  let entry = archive.entries.get(name)
  if (!entry) {
    const lower = name.toLowerCase()
    entry = [...archive.entries.values()].find((e) => e.name.toLowerCase() === lower)
  }
  if (!entry) return null
  return parseXml(decodeXml(await readZipEntry(archive.bytes, entry)))
}

/** Where the part's relationship of the given type points, if it has one. */
async function related(archive: Archive, part: string, type: string): Promise<string | null> {
  const slash = part.lastIndexOf('/')
  const relsName = `${part.slice(0, slash + 1)}_rels/${part.slice(slash + 1)}.rels`
  const rels = await readPart(archive, relsName)
  if (!rels) return null
  for (const r of elements(rels)) {
    if (r.name !== 'Relationship') continue
    if (!attribute(r, '', 'Type')?.endsWith(`/${type}`)) continue
    if (attribute(r, '', 'TargetMode') === 'External') continue
    const target = attribute(r, '', 'Target')
    if (target) return resolvePart(part, target)
  }
  return null
}

/** The paragraphs and tables of a DOCX file, in order. Throws `DocxError`. */
export async function readDocx(bytes: Uint8Array): Promise<DocxBlock[]> {
  try {
    const archive = { bytes, entries: listZip(bytes) }
    const main = (await related(archive, '', 'officeDocument')) ?? 'word/document.xml'
    const document = await readPart(archive, main)
    const body = document && child(document, 'body')
    if (!document || !isW(document, 'document') || !body)
      throw new DocxError('not-docx', 'No Word document in the archive')
    const stylesPart = await related(archive, main, 'styles')
    const styles = readStyles(stylesPart ? await readPart(archive, stylesPart) : null)
    return new Reader(styles).blocks(body)
  } catch (e) {
    if (e instanceof DocxError) throw e
    if (e instanceof ZipError)
      throw new DocxError(e.code === 'ole' ? 'old-or-protected' : e.code, e.message)
    if (e instanceof XmlError) throw new DocxError('damaged', e.message)
    throw e
  }
}
