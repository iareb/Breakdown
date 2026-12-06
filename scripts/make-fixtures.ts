// Generates the test scripts in fixtures/generated/: made-up chapters in the author's exact Word
// format, each with a JSON file of what a correct parser must find in it. Run with `pnpm fixtures`.
// The stories are invented; the format and its quirks are copied from the real scripts
// (fixtures/README.md lists them).

import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { writeDocx, type Paragraph, type Run, type Style } from './docx.ts'

type BalloonType = 'dialogue' | 'thought' | 'caption' | 'narration' | 'sfx'

/** Light warnings a correct import gives, never blocking. */
type WarningKind =
  | 'count-mismatch' // the heading declares a panel count different from the panels found
  | 'numbering-gap' // panel numbers are not 1, 2, 3…
  | 'no-panels' // a page without numbered panels
  | 'orphan-balloon' // a balloon before the page's first panel
  | 'double-heading-without-line' // `PAGINA 8 & 9` without a DOPPIA SPLASH PAGE line
  | 'double-line-without-heading' // DOPPIA SPLASH PAGE under a heading with one page number
  | 'not-a-print-spread' // a double page that does not start on an even page
  | 'splash-with-several-panels'

type ExpectedPage = {
  number: number
  /** The second page number of a double page (`PAGINA 18 & 19`). */
  number2: number | null
  /** The count declared in the heading, if any. */
  declaredPanels: number | null
  panels: number
  /** Balloons inside panels; balloons before the first panel are counted in `orphanBalloons`. */
  balloons: number
  double: boolean
  splash: boolean
}

type ExpectedHint = { page: number; panel: number | null; sentence: string; meaning: string[] }

type Expected = {
  file: string
  title: string
  author: string
  pages: ExpectedPage[]
  /** `balloons` and `byType` count every balloon, orphans included. */
  totals: { pages: number; panels: number; balloons: number; byType: Record<BalloonType, number> }
  orphanBalloons: number
  /** Dialogue paragraphs without `NAME:`, kept as balloons without a speaker. */
  unlabeledBalloons: number
  emptyParagraphs: number
  /** Layout sentences and what they mean. Notes that are not about layout are not listed. */
  hints: ExpectedHint[]
  warnings: { page: number; kind: WarningKind }[]
}

const COUNT_WORDS = ['', 'un', 'due', 'tre', 'quattro', 'cinque', 'sei', 'sette', 'otto', 'nove']

/**
 * Text with emphasis to runs: `**bold**` and `_italic_`, as in the scripts. Plain text that
 * Word happens to store in two runs is written `a|b`.
 */
function runs(text: string): Run[] {
  const out: Run[] = []
  for (const part of text.split(/(\*\*[^*]+\*\*|_[^_]+_|\|)/)) {
    if (part === '' || part === '|') continue
    if (part.startsWith('**')) out.push({ text: part.slice(2, -2), flags: 'b' })
    else if (part.startsWith('_') && part.length > 1)
      out.push({ text: part.slice(1, -1), flags: 'i' })
    else out.push({ text: part, flags: '' })
  }
  return out
}

/** How Word stored the bold "Pannello N:" in the real scripts. */
type PanelBold = 'whole' | 'split' | 'colon-outside'

class ScriptBuilder {
  readonly paragraphs: Paragraph[] = []
  readonly expected: Expected
  private page: ExpectedPage | null = null
  private panel = 0

  constructor(file: string, title: string, author: string) {
    this.expected = {
      file,
      title,
      author,
      pages: [],
      totals: {
        pages: 0,
        panels: 0,
        balloons: 0,
        byType: { dialogue: 0, thought: 0, caption: 0, narration: 0, sfx: 0 },
      },
      orphanBalloons: 0,
      unlabeledBalloons: 0,
      emptyParagraphs: 0,
      hints: [],
      warnings: [],
    }
    this.add('', [{ text: title, flags: '' }])
    this.add('', [{ text: author, flags: '' }])
  }

  private add(style: Style, r: Run[], pageBreakMark = false): this {
    this.paragraphs.push({ style, runs: r, pageBreakMark })
    return this
  }

  private current(): ExpectedPage {
    if (!this.page) throw new Error('No page yet')
    return this.page
  }

  /** `PAGINA n`, `PAGINA n & m`, with the panel count in words when `declared` is given. */
  heading(n: number, opts: { to?: number; join?: string; declared?: number } = {}): this {
    const second = opts.to ? ` ${opts.join ?? '&'} ${opts.to}` : ''
    const count = opts.declared
      ? ` (${COUNT_WORDS[opts.declared]} ${opts.declared === 1 ? 'pannello' : 'pannelli'})`
      : ''
    this.page = {
      number: n,
      number2: opts.to ?? null,
      declaredPanels: opts.declared ?? null,
      panels: 0,
      balloons: 0,
      double: !!opts.to,
      splash: false,
    }
    this.panel = 0
    this.expected.pages.push(this.page)
    // Word records where it last broke the page at the start of most headings
    return this.add('Heading1', [{ text: `PAGINA ${n}${second}${count}`, flags: '' }], n > 1)
  }

  /** A page note: before the panels, in the Comics Panel or Comics Description style. */
  note(text: string, opts: { style?: Style; hints?: Record<string, string[]> } = {}): this {
    const page = this.current()
    if (/^DOPPIA SPLASH PAGE/.test(text)) page.double = true
    else if (/^SPLASH PAGE/.test(text)) page.splash = true
    for (const [sentence, meaning] of Object.entries(opts.hints ?? {})) {
      this.expected.hints.push({ page: page.number, panel: null, sentence, meaning })
    }
    return this.add(opts.style ?? 'ComicsPanel', runs(text))
  }

  /** `Pannello n: description`. A description starting with SPLASH PAGE makes a splash page. */
  panelHead(
    n: number,
    description: string,
    opts: { bold?: PanelBold; hints?: Record<string, string[]> } = {},
  ): this {
    const page = this.current()
    page.panels++
    this.panel = n
    this.expected.totals.panels++
    if (/^SPLASH PAGE/.test(description)) page.splash = true
    for (const [sentence, meaning] of Object.entries(opts.hints ?? {})) {
      this.expected.hints.push({ page: page.number, panel: n, sentence, meaning })
    }
    const head: Run[] =
      opts.bold === 'split'
        ? [
            { text: 'Pannello ', flags: 'b' },
            { text: String(n), flags: 'b' },
            { text: ': ', flags: 'b' },
          ]
        : opts.bold === 'colon-outside'
          ? [
              { text: `Pannello ${n}`, flags: 'b' },
              { text: ': ', flags: '' },
            ]
          : [{ text: `Pannello ${n}: `, flags: 'b' }]
    return this.add('ComicsPanel', [...head, ...runs(description)])
  }

  /** Another paragraph of the current panel's description. */
  more(text: string): this {
    return this.add('ComicsPanel', runs(text))
  }

  /** A balloon: `LABEL:` and a tab, then the text, in the Comics Dialogue style. */
  say(type: BalloonType, label: string, text: string, opts: { tabs?: number } = {}): this {
    const page = this.current()
    if (this.panel === 0) {
      this.expected.orphanBalloons++
      this.expected.warnings.push({ page: page.number, kind: 'orphan-balloon' })
    } else {
      page.balloons++
    }
    this.expected.totals.balloons++
    this.expected.totals.byType[type]++
    const tabs = '\t'.repeat(opts.tabs ?? 1)
    return this.add('ComicsDialogue', [{ text: `${label}:${tabs}`, flags: '' }, ...runs(text)])
  }

  /** A dialogue paragraph without `NAME:`, as in unfinished scripts. */
  sayUnlabeled(text: string): this {
    const page = this.current()
    page.balloons++
    this.expected.totals.balloons++
    this.expected.totals.byType.dialogue++
    this.expected.unlabeledBalloons++
    return this.add('ComicsDialogue', runs(text))
  }

  empty(style: Style = 'ComicsPanel'): this {
    this.expected.emptyParagraphs++
    return this.add(style, [])
  }

  warn(kind: WarningKind): this {
    this.expected.warnings.push({ page: this.current().number, kind })
    return this
  }

  /** `FINE`, bold, in the Comics Description style: not part of any panel. */
  end(): this {
    return this.add('ComicsDescription', [{ text: 'FINE', flags: 'b' }])
  }

  build() {
    this.expected.totals.pages = this.expected.pages.length
    return { title: this.expected.title, paragraphs: this.paragraphs, expected: this.expected }
  }
}

// A whole chapter in the everyday format: every dialogue variant, the three ways "Pannello N:"
// is stored, layout notes, a splash page and a double page.
function basic() {
  const s = new ScriptBuilder(
    'basic.docx',
    'VETROLARGO #1 – «LA LUCE SPENTA»',
    'Scritto da Ada Esempio\n© 2026',
  )

  s.heading(1, { declared: 3 })
    .note('La storia si apre di notte, durante una tempesta che dura da giorni.', {
      style: 'ComicsDescription',
    })
    .panelHead(
      1,
      'CAMPO LUNGHISSIMO. Un’isola rocciosa in mezzo al mare in tempesta. Sulla punta più alta, un faro spento.',
    )
    .say('caption', 'DIDASCALIA', 'Vetrolargo, isola del Nord. Terza notte di tempesta.')
    .panelHead(
      2,
      'CAMPO LUNGO. Dentro la lanterna del faro. MARA, una ragazza con un impermeabile giallo, prova a riaccendere la lampada.',
      { bold: 'split' },
    )
    .say('dialogue', 'MARA', 'Dai, **dai**… accenditi!')
    .panelHead(3, 'PRIMO PIANO di Mara, il viso bagnato, la torcia stretta tra i denti.', {
      bold: 'colon-outside',
    })
    .say('thought', 'MARA (pensa)', 'Se la luce resta spenta, le navi non vedranno gli scogli.')

  s.heading(2, { declared: 4 })
    .note('Il primo pannello è il più grande della pagina.', {
      hints: { 'Il primo pannello è il più grande della pagina.': ['panel 1 largest'] },
    })
    .panelHead(1, 'TOTALE. La scala a chiocciola del faro, vista dall’alto. Mara scende di corsa.')
    .say('sfx', 'SFX', 'TUMP TUMP TUMP')
    .panelHead(2, 'DALL’ALTO. Mara apre la porta della stanza dei motori. Esce del fumo.')
    .say('sfx', 'SFX (porta)', 'SKREEEK')
    .panelHead(3, 'PARTICOLARE. Un ingranaggio spezzato a terra.')
    .say('dialogue', 'TEO (OFF)', 'Mara? Sei tu?')
    .panelHead(4, 'CAMPO MEDIO. Dal fumo esce TEO, il fratello minore, con una lanterna a olio.', {
      bold: 'split',
    })
    .say('dialogue', 'TEO', 'Ho sentito un rumore. Il **generatore** è morto, vero?')
    .say('dialogue', 'MARA', 'Peggio. Qualcuno l’ha rotto.')

  s.heading(3, { declared: 5 })
    .note(
      'Cinque pannelli verticali. Il secondo è il più grande. Il quarto e il quinto stanno uno sotto l’altro.',
      {
        hints: {
          'Cinque pannelli verticali.': ['panels 1–5 vertical'],
          'Il secondo è il più grande.': ['panel 2 largest'],
          'Il quarto e il quinto stanno uno sotto l’altro.': ['panels 4 and 5 stacked'],
        },
      },
    )
    .panelHead(1, 'PRIMO PIANO di Teo, spaventato.')
    .say('dialogue', 'TEO', 'Rotto? Chi verrebbe fin qui, con questo mare?')
    .panelHead(
      2,
      'CAMPO LUNGO. Mara e Teo davanti alla finestra. |Fuori, lontano, le luci di una nave che _si avvicina_ alla costa.',
    )
    .say('narration', 'NARRATORE', 'La nave si chiamava Albatro. Portava trenta passeggeri.')
    .panelHead(3, 'PARTICOLARE. La mano di Mara stringe una chiave inglese.')
    .panelHead(4, 'PRIMO PIANO di Mara.', { bold: 'colon-outside' })
    .say('dialogue', 'MARA', 'Allora lo aggiustiamo noi.')
    .panelHead(5, 'PRIMO PIANO di Teo.')
    .say('dialogue', 'TEO', 'Noi? **Adesso?**', { tabs: 2 })

  s.heading(4, { declared: 1 })
    .note('SPLASH PAGE.')
    .panelHead(
      1,
      'CAMPO LUNGHISSIMO. Il faro visto dal mare, piccolissimo sotto un cielo pieno di fulmini. Una sagoma metallica sale lungo la scogliera.',
    )
    .say(
      'narration',
      'NARRAZIONE DI MARA',
      'Quella notte capii che non eravamo **soli** sull’isola.',
    )
    .say('sfx', 'SFX', 'KRA-KOOOM')

  s.heading(5, { declared: 4 })
    .panelHead(1, 'CAMPO MEDIO. Mara e Teo lavorano al generatore. Teo regge la lanterna.')
    .more('Sullo sfondo, la porta è rimasta socchiusa.')
    .say('dialogue', 'MARA', 'Passami la chiave da dieci.')
    .panelHead(2, 'PRIMO PIANO della porta socchiusa. Due luci rosse nel buio.')
    .panelHead(3, 'Piccolo pannello. PARTICOLARE. Le luci rosse si accendono.', {
      hints: { 'Piccolo pannello.': ['panel 3 small'] },
    })
    .say('sfx', 'SFX', 'BIP')
    .panelHead(
      4,
      'Il pannello più grande della pagina. CAMPO LUNGO. Sulla porta c’è SENTINELLA #4, un vecchio robot di manutenzione alto due metri.',
      { hints: { 'Il pannello più grande della pagina.': ['panel 4 largest'] } },
    )
    .say('dialogue', 'SENTINELLA #4', 'Generatore danneggiato. Intrusi rilevati: **due**.')
    .empty()

  s.heading(6, { to: 7, declared: 1 })
    .note('DOPPIA SPLASH PAGE.')
    .panelHead(
      1,
      'TOTALE. La stanza dei motori vista di lato, su due pagine. A sinistra Mara e Teo, a destra Sentinella #4 che alza un braccio. Al centro il generatore, aperto.',
    )
    .say('dialogue', 'TEO', 'Mara…')
    .say('dialogue', 'VOCE (OFF)', 'Fermi tutti!')

  s.heading(8, { declared: 4 })
    .note('Il terzo pannello occupa metà della pagina.', {
      hints: { 'Il terzo pannello occupa metà della pagina.': ['panel 3 about half of the page'] },
    })
    .panelHead(
      1,
      'CONTROCAMPO. Sulla porta opposta c’è il VECCHIO GUARDIANO, con un fucile da segnalazione.',
    )
    .say('dialogue', 'VECCHIO GUARDIANO', 'Sentinella, a cuccia!')
    .panelHead(2, 'PRIMO PIANO di Sentinella #4, che abbassa il braccio.')
    .say('dialogue', 'SENTINELLA #4', 'Comando accettato.\nModalità riposo.')
    .panelHead(3, 'CAMPO LUNGO. Il guardiano entra zoppicando. I tre si guardano.')
    .say('dialogue', 'MARA', 'Nonno? Credevamo fossi in paese!')
    .say('dialogue', 'VECCHIO GUARDIANO', 'Il traghetto non è partito. E per fortuna.')
    .panelHead(4, 'PRIMO PIANO del guardiano.')
    .say('thought', 'VECCHIO GUARDIANO (pensa)', 'Qualcuno vuole il faro spento. E so **chi**.')

  s.heading(9, { declared: 3 })
    .panelHead(1, 'Transizione. Fuori, la nave Albatro sempre più vicina agli scogli.')
    .say('caption', 'DIDASCALIA', 'Nello stesso momento.')
    .panelHead(
      2,
      'DAL BASSO. Sul ponte della nave, un uomo col cappuccio guarda il faro con un cannocchiale.',
    )
    .say('dialogue', 'UOMO COL CAPPUCCIO', 'Perfetto. Ancora spento.')
    .panelHead(3, 'PRIMISSIMO PIANO dell’occhio dell’uomo nel cannocchiale.')

  s.heading(10, { declared: 2 })
    .note('Il primo pannello è il più grande; è verticale e occupa 2/3 della pagina.', {
      hints: {
        'Il primo pannello è il più grande': ['panel 1 largest'],
        'è verticale e occupa 2/3 della pagina.': [
          'panel 1 vertical',
          'panel 1 about 2/3 of the page',
        ],
      },
    })
    .panelHead(1, 'CAMPO LUNGO. Mara corre su per le scale con un pezzo di ricambio in mano.')
    .say('dialogue', 'MARA', 'Teo, tieni pronto l’interruttore!')
    .panelHead(2, 'PRIMO PIANO di Teo con la mano sulla leva.')
    .say('dialogue', 'TEO', 'Pronto!')
    .end()

  return s.build()
}

// A chapter still being written: pages without a declared count, a placeholder panel, empty
// paragraphs, a line of dialogue without a speaker, a page with no panels yet.
function unfinished() {
  const s = new ScriptBuilder(
    'unfinished.docx',
    'VETROLARGO #2 – «LA NAVE»',
    'Scritto da Ada Esempio\n© 2026',
  )

  s.heading(1, { declared: 3 })
    .panelHead(1, 'CAMPO LUNGO. L’Albatro tra le onde, di notte.')
    .say('caption', 'DIDASCALIA', 'A bordo dell’Albatro.')
    .panelHead(2, 'CAMPO MEDIO. La plancia. Il CAPITANO al timone.')
    .say('dialogue', 'CAPITANO', 'Dov’è finita la luce del faro?')
    .panelHead(3, 'PRIMO PIANO del capitano, preoccupato.')

  s.heading(2)
    .panelHead(1, 'TOTALE. Il corridoio delle cabine. L’uomo col cappuccio cammina in fretta.')
    .panelHead(2, 'PARTICOLARE. Una radio nascosta sotto il cappotto.')
    .say('sfx', 'SFX', 'KSSHH')

  s.heading(3)
    .empty()
    .panelHead(1, 'CAMPO MEDIO. La sala radio della nave.')
    .panelHead(2, 'PRIMO PIANO dell’operatore radio.')
    .say('dialogue', 'OPERATORE', 'Capitano, nessuna risposta dal faro.')
    .panelHead(3, '')
    .empty()
    .empty('ComicsDialogue')

  s.heading(4)
    .panelHead(1, 'CAMPO MEDIO. Di nuovo nel faro. Teo davanti all’interruttore.')
    .sayUnlabeled('Qui va una battuta di Teo, da scrivere.')
    .panelHead(2, 'PRIMO PIANO di Mara.')

  s.heading(5).note('Pagina ancora da scrivere.', { style: 'ComicsDescription' }).warn('no-panels')

  return s.build()
}

// Built cases where the signals disagree or the structure is off: every light warning the
// import report can give, plus the accepted variants of double page headings.
function conflicts() {
  const s = new ScriptBuilder(
    'conflicts.docx',
    'VETROLARGO #3 – «CASI LIMITE»',
    'Scritto da Ada Esempio\n© 2026',
  )

  s.heading(1, { declared: 3 })
    .warn('count-mismatch')
    .panelHead(1, 'CAMPO LUNGO. Il molo dell’isola.')
    .panelHead(2, 'CAMPO MEDIO. Il guardiano lega una barca.')
    .panelHead(3, 'PRIMO PIANO del guardiano.')
    .panelHead(4, 'PARTICOLARE. Il nodo della corda.')

  s.heading(2, { declared: 3 })
    .warn('numbering-gap')
    .panelHead(1, 'CAMPO LUNGO. La barca si allontana.')
    .panelHead(2, 'CAMPO MEDIO. Mara saluta dal molo.')
    .panelHead(4, 'PRIMO PIANO di Mara.')

  s.heading(3, { declared: 2 })
    .say('dialogue', 'MARA', 'Questa battuta viene prima di ogni pannello.')
    .panelHead(1, 'CAMPO MEDIO. Mara torna verso il faro.')
    .panelHead(2, 'PRIMO PIANO di Teo sulla porta.')

  s.heading(4, { declared: 2 })
    .panelHead(1, 'CAMPO LUNGO. Il faro al tramonto.')
    .panelHead(2, 'PRIMO PIANO della lanterna.')

  s.heading(5, { to: 6, declared: 1 })
    .warn('not-a-print-spread')
    .note('DOPPIA SPLASH PAGE.')
    .panelHead(1, 'CAMPO LUNGHISSIMO. Il mare intorno all’isola, da un’estremità all’altra.')

  s.heading(7, { declared: 1 })
    .warn('double-line-without-heading')
    .note('DOPPIA SPLASH PAGE.')
    .panelHead(1, 'TOTALE. La scogliera vista dal mare.')

  s.heading(8, { to: 9, declared: 1 })
    .warn('double-heading-without-line')
    .panelHead(1, 'CAMPO LUNGHISSIMO. Il cielo stellato sopra il faro.')

  s.heading(10, { declared: 2 })
    .warn('splash-with-several-panels')
    .note('SPLASH PAGE.')
    .panelHead(1, 'CAMPO LUNGHISSIMO. L’isola intera.')
    .panelHead(2, 'PARTICOLARE. Una finestra accesa.')

  s.heading(11, { declared: 1 }).panelHead(
    1,
    'SPLASH PAGE. CAMPO LUNGHISSIMO. Il faro torna ad accendersi.',
  )

  s.heading(12, { to: 13, join: '–', declared: 1 })
    .note('DOPPIA SPLASH PAGE.')
    .panelHead(1, 'TOTALE. Il fascio di luce attraversa il mare, da una pagina all’altra.')

  return s.build()
}

// One page per kind of layout sentence the scripts use, and two notes that are not about layout.
function hints() {
  const s = new ScriptBuilder(
    'hints.docx',
    'VETROLARGO – INDICAZIONI DI LAYOUT',
    'Scritto da Ada Esempio\n© 2026',
  )
  const panels = (from: number, to: number) => {
    for (let n = from; n <= to; n++) s.panelHead(n, `CAMPO MEDIO. Il pannello numero ${n}.`)
  }

  s.heading(1, { declared: 4 }).note('Il primo pannello è il più grande della pagina.', {
    hints: { 'Il primo pannello è il più grande della pagina.': ['panel 1 largest'] },
  })
  panels(1, 4)

  s.heading(2, { declared: 3 }).note(
    'Il primo pannello è il più grande; è orizzontale e occupa 2/3 della pagina. I pannelli 2 e 3 sono verticali, uno sotto l’altro.',
    {
      hints: {
        'Il primo pannello è il più grande': ['panel 1 largest'],
        'è orizzontale e occupa 2/3 della pagina.': [
          'panel 1 horizontal',
          'panel 1 about 2/3 of the page',
        ],
        'I pannelli 2 e 3 sono verticali, uno sotto l’altro.': [
          'panels 2–3 vertical',
          'panels 2 and 3 stacked',
        ],
      },
    },
  )
  panels(1, 3)

  s.heading(3, { declared: 5 }).note(
    'Cinque pannelli verticali. Il terzo è il più grande. Il quarto e il quinto stanno uno sotto l’altro.',
    {
      hints: {
        'Cinque pannelli verticali.': ['panels 1–5 vertical'],
        'Il terzo è il più grande.': ['panel 3 largest'],
        'Il quarto e il quinto stanno uno sotto l’altro.': ['panels 4 and 5 stacked'],
      },
    },
  )
  panels(1, 5)

  s.heading(4, { declared: 5 }).note(
    'I primi tre pannelli sono disposti in una griglia orizzontale.',
    {
      hints: {
        'I primi tre pannelli sono disposti in una griglia orizzontale.': ['panels 1–3 in a row'],
      },
    },
  )
  panels(1, 5)

  s.heading(5, { declared: 4 }).note(
    'Pannelli orizzontali. I primi tre pannelli crescono in dimensione; il quarto è più piccolo.',
    {
      hints: {
        'Pannelli orizzontali.': ['panels 1–4 horizontal'],
        'I primi tre pannelli crescono in dimensione': ['panels 1–3 growing in size'],
        'il quarto è più piccolo.': ['panel 4 small'],
      },
    },
  )
  panels(1, 4)

  s.heading(6, { declared: 3 })
  panels(1, 1)
  s.panelHead(
    2,
    'Pannello verticale, occupa circa un terzo della pagina. CAMPO MEDIO. Il pannello numero 2.',
    {
      hints: {
        'Pannello verticale, occupa circa un terzo della pagina.': [
          'panel 2 vertical',
          'panel 2 about 1/3 of the page',
        ],
      },
    },
  )
  panels(3, 3)

  s.heading(7, { declared: 4 })
  s.panelHead(1, 'Il pannello più grande della pagina. CAMPO LUNGO. Il pannello numero 1.', {
    hints: { 'Il pannello più grande della pagina.': ['panel 1 largest'] },
  })
  panels(2, 3)
  s.panelHead(4, 'Piccolo pannello. PARTICOLARE. Il pannello numero 4.', {
    hints: { 'Piccolo pannello.': ['panel 4 small'] },
  })

  s.heading(8, { declared: 4 }).note('L’ultimo pannello occupa metà della pagina.', {
    hints: { 'L’ultimo pannello occupa metà della pagina.': ['panel 4 about half of the page'] },
  })
  panels(1, 4)

  // Notes about a panel that say nothing about layout: they stay notes, not hints
  s.heading(9, { declared: 3 }).note('Il primo pannello ricorda la copertina del capitolo.')
  panels(1, 3)

  s.heading(10, { declared: 2 }).note('In questa pagina Mara ricorda la sua infanzia sull’isola.', {
    style: 'ComicsDescription',
  })
  panels(1, 2)

  return s.build()
}

const root = join(dirname(fileURLToPath(import.meta.url)), '..', 'fixtures', 'generated')
mkdirSync(root, { recursive: true })
for (const script of [basic(), unfinished(), conflicts(), hints()]) {
  const name = script.expected.file
  writeFileSync(join(root, name), writeDocx(script))
  writeFileSync(
    join(root, name.replace(/\.docx$/, '.expected.json')),
    JSON.stringify(script.expected, null, 2) + '\n',
  )
  const t = script.expected.totals
  console.log(`${name}: ${t.pages} pages, ${t.panels} panels, ${t.balloons} balloons`)
}
