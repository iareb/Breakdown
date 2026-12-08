import { describe, expect, it } from 'vitest'
import { classify, isLayoutNote, parseBalloon, parseHeading } from './classify.ts'
import type { DocxParagraph, DocxRun } from './docx.ts'

const NBSP = String.fromCharCode(0xa0)

const r = (text: string, bold = false): DocxRun => ({
  text,
  bold,
  italic: false,
  underline: false,
})

const para = (style: string, styleName: string, ...runs: DocxRun[]): DocxParagraph => ({
  kind: 'paragraph',
  style,
  styleName,
  runs,
})

describe('parseHeading', () => {
  it.each([
    ['PAGINA 3', { number: 3, number2: null, declaredPanels: null }],
    ['PAGINA 3 (quattro pannelli)', { number: 3, number2: null, declaredPanels: 4 }],
    ['PAGINA 4 (un pannello)', { number: 4, number2: null, declaredPanels: 1 }],
    ['Pagina 5 (6 pannelli)', { number: 5, number2: null, declaredPanels: 6 }],
    ['PAGINA 18 & 19 (un pannello)', { number: 18, number2: 19, declaredPanels: 1 }],
    ['PAGINA 12 – 13', { number: 12, number2: 13, declaredPanels: null }],
    ['PAGINE 20+21', { number: 20, number2: 21, declaredPanels: null }],
    ['PAGINA 7 (vedi pagina 3)', { number: 7, number2: null, declaredPanels: null }],
  ])('reads %s', (text, heading) => {
    expect(parseHeading(text)).toEqual(heading)
  })

  it('refuses text that is not a page heading', () => {
    expect(parseHeading('Capitolo primo')).toBeNull()
    expect(parseHeading('PAGINA senza numero')).toBeNull()
  })
})

describe('parseBalloon', () => {
  it.each([
    ['MARA', 'dialogue', 'MARA', [], false],
    ['MARA (pensa)', 'thought', 'MARA', ['pensa'], false],
    ['TEO (OFF)', 'dialogue', 'TEO', ['off'], true],
    ['VOCE (OFF)', 'dialogue', 'VOCE', ['off'], true],
    ['SFX', 'sfx', 'SFX', [], false],
    ['SFX (porta)', 'sfx', 'SFX', ['porta'], false],
    ['DIDASCALIA', 'caption', 'DIDASCALIA', [], false],
    ['NARRATORE', 'narration', 'NARRATORE', [], false],
    ['NARRAZIONE DI MARA', 'narration', 'NARRAZIONE DI MARA', [], false],
    ['SENTINELLA #4', 'dialogue', 'SENTINELLA #4', [], false],
  ])('reads the label %s', (label, type, speaker, modifiers, off) => {
    const b = parseBalloon([r(`${label}:\tCiao.`)])
    expect(b).toMatchObject({ type, speaker, modifiers, off, unlabeled: false, text: 'Ciao.' })
  })

  it('keeps the emphasis and line breaks of the text, without the label and the tabs', () => {
    const b = parseBalloon([r('MARA:\t\t'), r('Dai, '), r('dai', true), r('…\nadesso!  ')])
    expect(b.runs).toEqual([r('Dai, '), r('dai', true), r('…\nadesso!')])
    expect(b.text).toBe('Dai, dai…\nadesso!')
  })

  it('cuts the label inside a run', () => {
    const b = parseBalloon([r('TEO: Noi? '), r('Adesso?', true)])
    expect(b.runs).toEqual([r('Noi? '), r('Adesso?', true)])
  })

  it('keeps a line without a label as an unlabeled balloon', () => {
    const b = parseBalloon([r('  Qui va una battuta, da scrivere. ')])
    expect(b).toMatchObject({ type: 'dialogue', speaker: '', unlabeled: true })
    expect(b.text).toBe('Qui va una battuta, da scrivere.')
    const late = parseBalloon([
      r('Una battuta lunga senza nome che a un certo punto dice: eccoci.'),
    ])
    expect(late.unlabeled).toBe(true)
  })
})

describe('classify', () => {
  it('finds page headings by style, in any language of Word, or by their text alone', () => {
    expect(classify(para('Heading1', 'heading 1', r('PAGINA 2')))).toMatchObject({
      kind: 'heading',
      heading: { number: 2 },
    })
    expect(classify(para('Titolo1', 'heading 1', r('PAGINA 3')))).toMatchObject({
      kind: 'heading',
      heading: { number: 3 },
    })
    expect(classify(para('', '', r('PAGINA 4 (tre pannelli)')))).toMatchObject({
      kind: 'heading',
      heading: { number: 4, declaredPanels: 3 },
    })
    expect(classify(para('Heading1', 'heading 1', r('Prologo')))).toEqual({
      kind: 'heading',
      text: 'Prologo',
      heading: null,
    })
    // A description that starts like a heading is not one
    expect(
      classify(para('ComicsPanel', 'Comics Panel', r('Pagina 3 di un diario.'))),
    ).toMatchObject({ kind: 'text' })
  })

  it.each([
    ['Pannello 2: Una stanza.', 2, 'Una stanza.'],
    ['Pannello 2:', 2, ''],
    ['Pannello 3. Una stanza.', 3, 'Una stanza.'],
    ['Pannello 4) Una stanza.', 4, 'Una stanza.'],
    ['Pannello 5 – Una stanza.', 5, 'Una stanza.'],
    ['pannello 6 Una stanza.', 6, 'Una stanza.'],
  ])('reads the panel head %s', (text, number, description) => {
    expect(classify(para('ComicsPanel', 'Comics Panel', r(text)))).toEqual({
      kind: 'panel',
      number,
      description,
    })
  })

  it('reads balloons only in the dialogue style', () => {
    expect(classify(para('ComicsDialogue', 'Comics Dialogue', r('MARA:\tCiao.')))).toMatchObject({
      kind: 'balloon',
      balloon: { speaker: 'MARA' },
    })
    expect(classify(para('ComicsPanel', 'Comics Panel', r('MARA: Ciao.')))).toMatchObject({
      kind: 'text',
    })
  })

  it('sees empty paragraphs, tables, the end mark and no-break spaces', () => {
    expect(classify(para('ComicsPanel', 'Comics Panel', r(` \t${NBSP}`)))).toEqual({
      kind: 'empty',
    })
    expect(classify(para('ComicsPanel', 'Comics Panel'))).toEqual({ kind: 'empty' })
    expect(classify({ kind: 'table', rows: [] })).toEqual({ kind: 'table' })
    expect(classify(para('ComicsDescription', 'Comics Description', r('FINE', true)))).toEqual({
      kind: 'end',
    })
    expect(
      classify(para('ComicsPanel', 'Comics Panel', r(`Pannello${NBSP}2:${NBSP}Il molo.`))),
    ).toEqual({ kind: 'panel', number: 2, description: 'Il molo.' })
  })
})

describe('isLayoutNote', () => {
  it.each([
    ['SPLASH PAGE.', true],
    ['DOPPIA SPLASH PAGE', true],
    ['Il terzo pannello occupa metà della pagina.', true],
    ['I primi tre pannelli sono in fila.', true],
    ['Pannelli orizzontali.', true],
    ['Cinque pannelli verticali.', true],
    ['Sullo sfondo, la porta è rimasta socchiusa.', false],
    ['Stessa inquadratura di pagina 3.', false],
  ])('%s → %s', (text, layout) => {
    expect(isLayoutNote(text)).toBe(layout)
  })
})
