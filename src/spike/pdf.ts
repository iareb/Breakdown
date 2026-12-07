// Spike `save-pdf` (throwaway): the prototype's PDF writer, as it is, and a made-up chapter to
// write with it. Helvetica with WinAnsi encoding, no libraries. The real port comes with M1.

const WIN1252: Record<number, number> = {
  0x20ac: 0x80,
  0x201a: 0x82,
  0x0192: 0x83,
  0x201e: 0x84,
  0x2026: 0x85,
  0x2020: 0x86,
  0x2021: 0x87,
  0x02c6: 0x88,
  0x2030: 0x89,
  0x0160: 0x8a,
  0x2039: 0x8b,
  0x0152: 0x8c,
  0x017d: 0x8e,
  0x2018: 0x91,
  0x2019: 0x92,
  0x201c: 0x93,
  0x201d: 0x94,
  0x2022: 0x95,
  0x2013: 0x96,
  0x2014: 0x97,
  0x02dc: 0x98,
  0x2122: 0x99,
  0x0161: 0x9a,
  0x203a: 0x9b,
  0x0153: 0x9c,
  0x017e: 0x9e,
  0x0178: 0x9f,
}

function pdfStr(s: string): string {
  let o = ''
  for (const ch of s) {
    let c = ch.codePointAt(0)!
    if (c === 0xa0) c = 0x20
    if (WIN1252[c] !== undefined) c = WIN1252[c]
    else if (c > 255) c = 0x3f
    if (c < 32) c = 0x20
    o +=
      c === 0x28 || c === 0x29 || c === 0x5c
        ? '\\' + String.fromCharCode(c)
        : String.fromCharCode(c)
  }
  return o
}

const MM = 72 / 25.4
type Rgb = [number, number, number]

/** Rough Helvetica widths, enough to center a title in a test page. */
const measure = (s: string, bold: boolean, size: number) => s.length * size * (bold ? 0.56 : 0.5)

class PdfPage {
  s: string[] = []
  constructor(
    public w: number,
    public h: number,
  ) {}
  private y = (v: number) => ((this.h - v) * MM).toFixed(3)
  private x = (v: number) => (v * MM).toFixed(3)
  private col = (c: Rgb) => c.map((v) => v.toFixed(3)).join(' ')

  rect(x: number, y: number, w: number, h: number, o: { fill?: Rgb; stroke?: Rgb; lw?: number }) {
    let style = ''
    if (o.fill) style += `${this.col(o.fill)} rg\n`
    if (o.stroke) style += `${this.col(o.stroke)} RG\n${((o.lw ?? 0.3) * MM).toFixed(3)} w\n`
    const paint = o.fill && o.stroke ? 'B' : o.fill ? 'f' : 'S'
    this.s.push(
      `q\n${style}${this.x(x)} ${this.y(y + h)} ${(w * MM).toFixed(3)} ${(h * MM).toFixed(3)} re ${paint}\nQ`,
    )
  }

  /** `y` is the baseline, in mm from the top. */
  text(
    str: string,
    x: number,
    y: number,
    o: { size?: number; bold?: boolean; align?: 'center' } = {},
  ) {
    const size = o.size ?? 3
    const xx = o.align === 'center' ? x - measure(str, !!o.bold, size) / 2 : x
    this.s.push(
      `q\n0 0 0 rg\nBT /${o.bold ? 'F2' : 'F1'} ${(size * MM).toFixed(3)} Tf ${this.x(xx)} ${this.y(y)} Td (${pdfStr(str)}) Tj ET\nQ`,
    )
  }
}

function buildPdf(pages: PdfPage[], title: string): Uint8Array {
  const objs: string[] = []
  const add = (s: string) => objs.push(s)
  add('')
  add('')
  const fonts = ['Helvetica', 'Helvetica-Bold'].map((n) =>
    add(`<< /Type /Font /Subtype /Type1 /BaseFont /${n} /Encoding /WinAnsiEncoding >>`),
  )
  const kids: number[] = []
  for (const pg of pages) {
    const content = pg.s.join('\n')
    const cid = add(`<< /Length ${content.length} >>\nstream\n${content}\nendstream`)
    kids.push(
      add(
        `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${(pg.w * MM).toFixed(2)} ${(pg.h * MM).toFixed(2)}] /Resources << /Font << /F1 ${fonts[0]} 0 R /F2 ${fonts[1]} 0 R >> >> /Contents ${cid} 0 R >>`,
      ),
    )
  }
  objs[0] = '<< /Type /Catalog /Pages 2 0 R >>'
  objs[1] = `<< /Type /Pages /Kids [${kids.map((k) => k + ' 0 R').join(' ')}] /Count ${kids.length} >>`
  const t16 = Array.from(title)
    .map((c) => c.codePointAt(0)!.toString(16).padStart(4, '0'))
    .join('')
  const info = add(`<< /Title <FEFF${t16}> /Producer (Breakdown spike save-pdf) >>`)
  let out = '%PDF-1.4\n%\xE2\xE3\xCF\xD3\n'
  const off: number[] = []
  objs.forEach((o, i) => {
    off.push(out.length)
    out += `${i + 1} 0 obj\n${o}\nendobj\n`
  })
  const xr = out.length
  out +=
    `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` +
    off.map((o) => String(o).padStart(10, '0') + ' 00000 n \n').join('')
  out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R /Info ${info} 0 R >>\nstartxref\n${xr}\n%%EOF\n`
  const u = new Uint8Array(out.length)
  for (let i = 0; i < out.length; i++) u[i] = out.charCodeAt(i) & 255
  return u
}

// Made-up lines, with the characters an Italian script uses: accents, «», curly quotes, dashes, …
const LINES = [
  'Il faro di Vetrolargo, all’alba. La luce gira ancora, più lenta del solito.',
  'Mara sale la scala a chiocciola — ogni gradino è un’eco.',
  'TEO: «Perché non si è spento? Il guardiano è andato via già da un’ora…»',
  'Sentinella #4 si gira verso la finestra: «Città in vista. Distanza: 3 km.»',
  'Il vecchio guardiano, di spalle, sulla scogliera. Il mare è calmo, quasi d’olio.',
  'Particolare: la mano di Mara sulla ringhiera, le nocche bianche.',
]

/** A chapter of `count` pages, four or five panels each; pages 6–7 make one A3 spread. */
export function testChapter(count: number): Uint8Array {
  const pages: PdfPage[] = []
  for (let n = 1; n <= count; n++) {
    const spread = n === 6 && count >= 7
    const pg = spread ? new PdfPage(420, 297) : new PdfPage(210, 297)
    const title = spread ? 'PAGINE 6 e 7 — doppia' : `PAGINA ${n}`
    pg.text(title, pg.w / 2, 14, { size: 5, bold: true, align: 'center' })
    const rows = n % 2 ? 2 : 3
    const panels = spread ? 3 : rows * 2 - (n % 3 === 0 ? 1 : 0)
    const top = 20
    const bottom = 277
    const gutter = 4
    const rowH = (bottom - top - gutter * (rows - 1)) / rows
    let k = 0
    for (let r = 0; r < rows && k < panels; r++) {
      const cols = spread ? (r === 0 ? 1 : 2) : panels - k === 1 ? 1 : 2
      const colW = (pg.w - 20 - gutter * (cols - 1)) / cols
      for (let c = 0; c < cols && k < panels; c++, k++) {
        const x = 10 + c * (colW + gutter)
        const y = top + r * (rowH + gutter)
        pg.rect(x, y, colW, rowH, { stroke: [0, 0, 0], lw: 0.5 })
        pg.text(`${k + 1}`, x + 2, y + 6, { size: 4, bold: true })
        pg.text(LINES[(n + k) % LINES.length], x + 2, y + 12, { size: 2.2 })
      }
    }
    pg.text(`Capitolo di prova · p. ${n}${spread ? '–7' : ''}`, pg.w / 2, 290, {
      size: 2.6,
      align: 'center',
    })
    pages.push(pg)
    if (spread) n++
  }
  return buildPdf(pages, `Capitolo di prova — ${count} pagine`)
}
