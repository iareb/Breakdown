import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { writeDocx } from '../../scripts/docx.ts'
import { fixtureScripts } from '../../scripts/fixtures.ts'
import { readDocx, type DocxBlock, type DocxRun } from './docx.ts'
import { describeHint } from './hints.ts'
import { parseScript } from './parse.ts'
import type { BalloonType, Chapter, ImportWarning } from './script.ts'
import { strings } from '../strings.ts'

const allBalloons = (ch: Chapter) =>
  ch.pages.flatMap((p) => [...p.orphanBalloons, ...p.panels.flatMap((pn) => pn.balloons)])

const pageOf = (w: ImportWarning) => ('page' in w ? w.page : null)

const byPage = (a: { page: number | null; kind: string }, b: typeof a) =>
  (a.page ?? -1) - (b.page ?? -1) || a.kind.localeCompare(b.kind)

describe('parseScript on the generated scripts', () => {
  for (const script of fixtureScripts()) {
    const e = script.expected
    it(`finds in ${e.file} what its expected file says`, async () => {
      const ch = parseScript(await readDocx(writeDocx(script)))

      expect(ch.title).toBe(e.title)
      expect(ch.author).toBe(e.author)
      expect(
        ch.pages.map((p) => ({
          number: p.number,
          number2: p.number2,
          declaredPanels: p.declaredPanels,
          panels: p.panels.length,
          balloons: p.panels.reduce((n, pn) => n + pn.balloons.length, 0),
          double: p.double,
          splash: p.splash,
        })),
      ).toEqual(e.pages)

      const balloons = allBalloons(ch)
      const byType: Record<BalloonType, number> = {
        dialogue: 0,
        thought: 0,
        caption: 0,
        narration: 0,
        sfx: 0,
      }
      for (const b of balloons) byType[b.type]++
      expect({
        pages: ch.pages.length,
        panels: ch.pages.reduce((n, p) => n + p.panels.length, 0),
        balloons: balloons.length,
        byType,
      }).toEqual(e.totals)
      expect(ch.pages.reduce((n, p) => n + p.orphanBalloons.length, 0)).toBe(e.orphanBalloons)
      expect(balloons.filter((b) => b.unlabeled).length).toBe(e.unlabeledBalloons)
      expect(ch.emptyParagraphs).toBe(e.emptyParagraphs)

      const warnings = ch.warnings.map((w) => ({ page: pageOf(w), kind: w.kind }))
      expect(warnings.sort(byPage)).toEqual([...e.warnings].sort(byPage))

      // Hints as the expected file lists them: one entry per sentence, with all its meanings
      const hints: { page: number; panel: number | null; sentence: string; meaning: string[] }[] =
        []
      for (const pg of ch.pages) {
        for (const h of pg.hints) {
          const panel = h.panel === null ? null : pg.panels[h.panel - 1].number
          const last = hints[hints.length - 1]
          if (
            last &&
            last.page === pg.number &&
            last.panel === panel &&
            last.sentence === h.sentence
          )
            last.meaning.push(describeHint(h, strings.hint))
          else
            hints.push({
              page: pg.number,
              panel,
              sentence: h.sentence,
              meaning: [describeHint(h, strings.hint)],
            })
        }
      }
      expect(hints).toEqual(e.hints)
    })
  }

  it('lists the notes about a panel that are not about layout', async () => {
    const hintsScript = fixtureScripts()[3]
    const ch = parseScript(await readDocx(writeDocx(hintsScript)))
    expect(ch.pages.map((pg) => pg.unrecognizedNotes)).toEqual([
      ...Array.from({ length: 8 }, () => []),
      ['Il primo pannello ricorda la copertina del capitolo.'],
      ['In questa pagina Mara ricorda la sua infanzia sull’isola.'],
    ])
  })

  it('keeps descriptions, notes and balloon text', async () => {
    const [basic] = fixtureScripts()
    const ch = parseScript(await readDocx(writeDocx(basic)))
    const page1 = ch.pages[0]
    expect(page1.heading).toBe('PAGINA 1 (tre pannelli)')
    expect(page1.notes).toEqual([
      'La storia si apre di notte, durante una tempesta che dura da giorni.',
    ])
    expect(page1.panels[1].description).toMatch(/^CAMPO LUNGO\. Dentro la lanterna/)
    expect(page1.panels[1].balloons[0]).toMatchObject({
      speaker: 'MARA',
      text: 'Dai, dai… accenditi!',
    })
    expect(page1.panels[1].balloons[0].runs.find((r) => r.bold)?.text).toBe('dai')
    // Notes that are not about layout are listed, layout lines are not
    expect(page1.unrecognizedNotes).toEqual(page1.notes)
    expect(ch.pages[3].unrecognizedNotes).toEqual([])
    // A second paragraph of a panel joins its description
    expect(ch.pages[4].panels[0].description).toBe(
      'CAMPO MEDIO. Mara e Teo lavorano al generatore. Teo regge la lanterna.\nSullo sfondo, la porta è rimasta socchiusa.',
    )
  })
})

const run = (text: string, bold = false): DocxRun => ({
  text,
  bold,
  italic: false,
  underline: false,
})
const p = (style: string, text: string): DocxBlock => ({
  kind: 'paragraph',
  style,
  styleName: '',
  runs: [run(text)],
})

describe('parseScript on unusual scripts', () => {
  it('reports what it cannot place, and loses nothing silently', () => {
    const ch = parseScript([
      p('', 'TITOLO'),
      p('', 'Autore'),
      p('', 'Una riga in più'),
      p('Heading1', 'Prologo'),
      p('Heading1', 'PAGINA 1'),
      { kind: 'table', rows: [['a']] },
      p('ComicsPanel', 'Pannello 1: Il molo.'),
      p('ComicsPanel', 'Il secondo pannello è più grande.'),
      p('ComicsPanel', 'Sullo sfondo, una barca.'),
      p('ComicsDialogue', 'MARA: Ciao.'),
      p('ComicsDescription', 'FINE'),
    ])
    expect(ch.title).toBe('TITOLO')
    expect(ch.author).toBe('Autore')
    expect(ch.warnings).toEqual([
      { kind: 'text-before-first-page', text: 'Una riga in più' },
      { kind: 'unrecognized-heading', page: null, text: 'Prologo' },
      { kind: 'table', page: 1 },
    ])
    const page = ch.pages[0]
    expect(page.notes).toEqual(['Il secondo pannello è più grande.'])
    expect(page.panels).toEqual([
      {
        number: 1,
        description: 'Il molo.\nSullo sfondo, una barca.',
        shot: null,
        balloons: [expect.objectContaining({ speaker: 'MARA', text: 'Ciao.' })],
      },
    ])
  })

  it('gives the details the import report shows', () => {
    const ch = parseScript([
      p('Heading1', 'PAGINA 3 & 4 (due pannelli)'),
      p('ComicsPanel', 'Pannello 1: Il mare.'),
      p('ComicsPanel', 'Pannello 3: Il cielo.'),
    ])
    expect(ch.warnings).toEqual([
      { kind: 'numbering-gap', page: 3, numbers: [1, 3] },
      { kind: 'double-heading-without-line', page: 3 },
      { kind: 'not-a-print-spread', page: 3, number2: 4 },
      { kind: 'splash-with-several-panels', page: 3, panels: 2 },
    ])
    const mismatch = parseScript([p('Heading1', 'PAGINA 1 (tre pannelli)')])
    expect(mismatch.warnings).toEqual([
      { kind: 'count-mismatch', page: 1, declared: 3, found: 0 },
      { kind: 'no-panels', page: 1 },
    ])
  })

  it('reads an empty script', () => {
    expect(parseScript([])).toEqual({
      title: '',
      author: '',
      pages: [],
      warnings: [],
      emptyParagraphs: 0,
    })
  })
})

// The author's real scripts, when they are in fixtures/local/ (never committed). The numbers
// are the prototype's on the three chapters of 5 December 2026.
const local = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'fixtures', 'local')
const localScripts = existsSync(local)
  ? readdirSync(local).filter((f) => f.toLowerCase().endsWith('.docx'))
  : []

describe.skipIf(localScripts.length === 0)('parseScript on the real scripts', () => {
  it('finds the pages, panels and balloons the prototype found', async () => {
    let pages = 0
    let panels = 0
    let balloons = 0
    for (const file of localScripts) {
      const ch = parseScript(await readDocx(new Uint8Array(readFileSync(join(local, file)))))
      pages += ch.pages.length
      panels += ch.pages.reduce((n, pg) => n + pg.panels.length, 0)
      balloons += allBalloons(ch).length
    }
    expect({ pages, panels, balloons }).toEqual({ pages: 63, panels: 263, balloons: 217 })
  })
})
