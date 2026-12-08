import { describe, expect, it } from 'vitest'
import { describeHint, extractHints, sentences } from './hints.ts'
import { strings } from '../strings.ts'

/** The meanings of a page note on a page with `count` panels. */
const note = (text: string, count = 4) =>
  extractHints(
    [text],
    Array.from({ length: count }, () => ''),
  ).hints.map((h) => describeHint(h, strings.hint))

describe('sentences', () => {
  it('splits after full stops, question and exclamation marks, and at semicolons', () => {
    expect(sentences('Il primo è grande; è orizzontale. Poi? Sì!\nFine')).toEqual([
      'Il primo è grande',
      'è orizzontale.',
      'Poi?',
      'Sì!',
      'Fine',
    ])
  })
})

describe('extractHints in page notes', () => {
  it.each([
    ['Il primo pannello è il più grande della pagina.', ['panel 1 largest']],
    ['Il terzo pannello è il più ampio.', ['panel 3 largest']],
    ['Il secondo è il più piccolo.', ['panel 2 small']],
    ['L’ultimo pannello occupa metà della pagina.', ['panel 4 about half of the page']],
    ['Il primo pannello occupa due terzi della pagina.', ['panel 1 about 2/3 of the page']],
    ['Il primo pannello occupa 3 / 4 della pagina.', ['panel 1 about 3/4 of the page']],
    ['Il primo pannello occupa un quarto della pagina.', ['panel 1 about 1/4 of the page']],
    ['Il primo pannello occupa la maggior parte della pagina.', ['panel 1 about 3/5 of the page']],
    ['Il primo pannello è quasi una splash.', ['panel 1 about 72% of the page']],
    ['Pannelli orizzontali.', ['panels 1–4 horizontal']],
    ['Cinque pannelli verticali.', ['panels 1–4 vertical']],
    ['Tutti i pannelli sono in fila.', ['panels 1–4 in a row']],
    ['I primi tre pannelli sono disposti in una griglia orizzontale.', ['panels 1–3 in a row']],
    ['Gli ultimi due pannelli sono affiancati.', ['panels 3 and 4 in a row']],
    ['I pannelli 1, 2 e 4 sono in colonna.', ['panels 1, 2 and 4 stacked']],
    ['I primi tre pannelli crescono in dimensione.', ['panels 1–3 growing in size']],
    ['Il quarto e il quinto stanno uno sotto l’altro.', ['panels 4 and 5 stacked'], 5],
    [
      'I pannelli 2 e 3 sono verticali, uno sotto l’altro.',
      ['panels 2 and 3 vertical', 'panels 2 and 3 stacked'],
    ],
  ])('%s', (text, meanings, count = 4) => {
    expect(note(text, count as number)).toEqual(meanings)
  })

  it('gives a sentence without a subject the previous one’s', () => {
    expect(
      note('Il primo pannello è il più grande; è orizzontale e occupa 2/3 della pagina.'),
    ).toEqual(['panel 1 largest', 'panel 1 horizontal', 'panel 1 about 2/3 of the page'])
  })

  it('lists note sentences that give no hint, but not the splash lines', () => {
    const { hints, unrecognized } = extractHints(
      [
        'SPLASH PAGE.',
        'Il primo pannello ricorda la copertina. Stessa inquadratura di pagina 3.',
        'Il quinto pannello è il più grande.',
      ],
      ['', '', ''],
    )
    expect(hints).toEqual([])
    // The fifth panel of a three-panel page: nothing to apply, so it is listed too
    expect(unrecognized).toEqual([
      'Il primo pannello ricorda la copertina.',
      'Stessa inquadratura di pagina 3.',
      'Il quinto pannello è il più grande.',
    ])
  })

  it('keeps the sentence, where it was and the value of a fraction', () => {
    const { hints } = extractHints(['Il secondo pannello occupa un terzo della pagina.'], ['', ''])
    expect(hints).toEqual([
      {
        kind: 'fraction',
        panels: [2],
        value: 1 / 3,
        sentence: 'Il secondo pannello occupa un terzo della pagina.',
        panel: null,
      },
    ])
  })
})

describe('extractHints in panel descriptions', () => {
  it('reads "the panel" as the panel the description belongs to', () => {
    const { hints, unrecognized } = extractHints(
      [],
      [
        'CAMPO LUNGO. Il faro.',
        'Pannello verticale, occupa circa un terzo della pagina. PRIMO PIANO di Mara.',
        'Piccolo pannello. PARTICOLARE.',
        'Il pannello più grande della pagina. Il pannello numero 4.',
      ],
    )
    expect(hints.map((h) => [h.panel, describeHint(h, strings.hint)])).toEqual([
      [2, 'panel 2 vertical'],
      [2, 'panel 2 about 1/3 of the page'],
      [3, 'panel 3 small'],
      [4, 'panel 4 largest'],
    ])
    expect(unrecognized).toEqual([])
  })

  it('does not read "the panel" in a page note, nor carry it to the next sentence', () => {
    expect(note('Pannello verticale.')).toEqual([])
    const { hints } = extractHints([], ['Il pannello è largo. Una torre verticale.'])
    expect(hints).toEqual([])
  })
})
