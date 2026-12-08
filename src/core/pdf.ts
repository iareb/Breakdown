// A small PDF writer: vector pages in mm from the top-left corner, rectangles, ellipses,
// polygons and text in the standard Helvetica faces (WinAnsi encoding, nothing embedded). No
// libraries; the bytes are the whole file.

import { winAnsiByte, type Measure } from './metrics.ts'

/** PDF points per mm. */
const MM = 72 / 25.4
/** Control point distance of a quarter ellipse made of a Bézier curve. */
const KAPPA = 0.5522847498

/** RGB, each from 0 to 1. */
export type Color = [number, number, number]

export type PaintStyle = {
  fill?: Color
  stroke?: Color
  /** Line width in mm; 0.3 when not given. */
  lineWidth?: number
  /** Dash and gap lengths in mm. */
  dash?: number[]
}

export type TextStyle = {
  /** Size in mm; 3 when not given. */
  size?: number
  bold?: boolean
  italic?: boolean
  color?: Color
  /** Where `x` is: the start of the text (the default), its centre or its end. */
  align?: 'left' | 'center' | 'right'
}

/** A string as a PDF literal string in WinAnsi bytes, brackets and backslashes escaped. */
export function pdfString(text: string): string {
  let out = ''
  for (const ch of text) {
    const c = winAnsiByte(ch.codePointAt(0)!)
    out +=
      c === 0x28 || c === 0x29 || c === 0x5c
        ? '\\' + String.fromCharCode(c)
        : String.fromCharCode(c)
  }
  return out
}

const n = (v: number) => v.toFixed(3)

/** One page being drawn; `measure` must be the metrics of the PDF's fonts. */
export class PdfPage {
  readonly width: number
  readonly height: number
  readonly content: string[] = []
  private readonly measure: Measure

  /** `width` and `height` in mm. */
  constructor(width: number, height: number, measure: Measure) {
    this.width = width
    this.height = height
    this.measure = measure
  }

  private x(v: number) {
    return n(v * MM)
  }

  private y(v: number) {
    return n((this.height - v) * MM)
  }

  private style(o: PaintStyle) {
    let t = ''
    if (o.fill) t += o.fill.map(n).join(' ') + ' rg\n'
    if (o.stroke) {
      t += o.stroke.map(n).join(' ') + ' RG\n' + n((o.lineWidth ?? 0.3) * MM) + ' w\n'
      t += o.dash ? `[${o.dash.map((v) => (v * MM).toFixed(2)).join(' ')}] 0 d\n` : '[] 0 d\n'
    }
    return t
  }

  private paint(o: PaintStyle) {
    return o.fill && o.stroke ? 'B' : o.fill ? 'f' : o.stroke ? 'S' : 'n'
  }

  rect(x: number, y: number, w: number, h: number, o: PaintStyle = {}) {
    this.content.push(
      `q\n${this.style(o)}${this.x(x)} ${this.y(y + h)} ${n(w * MM)} ${n(h * MM)} re ${this.paint(o)}\nQ`,
    )
  }

  /** An ellipse centred on `cx`, `cy` with radii `rx`, `ry`. */
  ellipse(cx: number, cy: number, rx: number, ry: number, o: PaintStyle = {}) {
    const X = (v: number) => this.x(v)
    const Y = (v: number) => this.y(v)
    const kx = rx * KAPPA
    const ky = ry * KAPPA
    this.content.push(
      `q\n${this.style(o)}${X(cx + rx)} ${Y(cy)} m\n` +
        `${X(cx + rx)} ${Y(cy - ky)} ${X(cx + kx)} ${Y(cy - ry)} ${X(cx)} ${Y(cy - ry)} c\n` +
        `${X(cx - kx)} ${Y(cy - ry)} ${X(cx - rx)} ${Y(cy - ky)} ${X(cx - rx)} ${Y(cy)} c\n` +
        `${X(cx - rx)} ${Y(cy + ky)} ${X(cx - kx)} ${Y(cy + ry)} ${X(cx)} ${Y(cy + ry)} c\n` +
        `${X(cx + kx)} ${Y(cy + ry)} ${X(cx + rx)} ${Y(cy + ky)} ${X(cx + rx)} ${Y(cy)} c\n` +
        `h ${this.paint(o)}\nQ`,
    )
  }

  /** A closed polygon. */
  polygon(points: [number, number][], o: PaintStyle = {}) {
    const path = points.map(([px, py], i) => `${this.x(px)} ${this.y(py)} ${i ? 'l' : 'm'}`)
    this.content.push(`q\n${this.style(o)}${path.join('\n')}\nh ${this.paint(o)}\nQ`)
  }

  /** Text on one line; `y` is its baseline. */
  text(text: string, x: number, y: number, o: TextStyle = {}) {
    const size = o.size ?? 3
    const font = o.bold ? (o.italic ? 'F4' : 'F2') : o.italic ? 'F3' : 'F1'
    const width = this.measure(text, !!o.bold, size)
    const start = o.align === 'center' ? x - width / 2 : o.align === 'right' ? x - width : x
    const color = (o.color ?? [0, 0, 0]).map(n).join(' ')
    this.content.push(
      `q\n${color} rg\nBT /${font} ${n(size * MM)} Tf ${this.x(start)} ${this.y(y)} Td (${pdfString(text)}) Tj ET\nQ`,
    )
  }

  /** A line made of pieces in different weights, from `x` or centred on it. */
  segments(
    segments: { text: string; bold: boolean }[],
    x: number,
    y: number,
    size: number,
    o: { color?: Color; align?: 'left' | 'center' } = {},
  ) {
    const width = segments.reduce((a, s) => a + this.measure(s.text, s.bold, size), 0)
    let at = o.align === 'center' ? x - width / 2 : x
    for (const s of segments) {
      this.text(s.text, at, y, { size, bold: s.bold, color: o.color })
      at += this.measure(s.text, s.bold, size)
    }
  }
}

const FONTS = ['Helvetica', 'Helvetica-Bold', 'Helvetica-Oblique', 'Helvetica-BoldOblique']

/** Hex UTF-16BE with its byte order mark, for text outside WinAnsi such as the title. */
const utf16 = (text: string) =>
  'FEFF' +
  Array.from({ length: text.length }, (_, i) => text.charCodeAt(i).toString(16).padStart(4, '0'))
    .join('')
    .toUpperCase()

/** The PDF file of the pages, in order. */
export function buildPdf(pages: PdfPage[], title: string): Uint8Array {
  const objects: string[] = ['', '']
  const add = (o: string) => objects.push(o)
  const fonts = FONTS.map((name) =>
    add(`<< /Type /Font /Subtype /Type1 /BaseFont /${name} /Encoding /WinAnsiEncoding >>`),
  )
  const fontDict = fonts.map((id, i) => `/F${i + 1} ${id} 0 R`).join(' ')
  const kids: number[] = []
  for (const page of pages) {
    const content = page.content.join('\n')
    const contentId = add(`<< /Length ${content.length} >>\nstream\n${content}\nendstream`)
    kids.push(
      add(
        `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${(page.width * MM).toFixed(2)} ${(page.height * MM).toFixed(2)}] ` +
          `/Resources << /Font << ${fontDict} >> >> /Contents ${contentId} 0 R >>`,
      ),
    )
  }
  objects[0] = '<< /Type /Catalog /Pages 2 0 R >>'
  objects[1] = `<< /Type /Pages /Kids [${kids.map((k) => k + ' 0 R').join(' ')}] /Count ${kids.length} >>`
  const info = add(`<< /Title <${utf16(title)}> /Producer (Breakdown) >>`)
  let out = '%PDF-1.4\n%\xE2\xE3\xCF\xD3\n'
  const offsets: number[] = []
  objects.forEach((o, i) => {
    offsets.push(out.length)
    out += `${i + 1} 0 obj\n${o}\nendobj\n`
  })
  const xref = out.length
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`
  out += offsets.map((o) => String(o).padStart(10, '0') + ' 00000 n \n').join('')
  out += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R /Info ${info} 0 R >>\n`
  out += `startxref\n${xref}\n%%EOF\n`
  // Every character is a byte: the text went through WinAnsi and the rest is ASCII.
  const bytes = new Uint8Array(out.length)
  for (let i = 0; i < out.length; i++) bytes[i] = out.charCodeAt(i) & 255
  return bytes
}
