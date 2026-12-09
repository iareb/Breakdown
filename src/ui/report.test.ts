import { describe, expect, it } from 'vitest'
import { writeDocx } from '../../scripts/docx.ts'
import { fixtureScripts } from '../../scripts/fixtures.ts'
import { openScript } from '../core/load.ts'
import { NEW_WORK } from '../core/reload.ts'
import { strings } from '../strings.ts'
import { buildReport } from './report.ts'

const scripts = await Promise.all(
  fixtureScripts().map(async (s) => ({
    expected: s.expected,
    open: await openScript(writeDocx(s), s.expected.file, null),
  })),
)

describe('buildReport', () => {
  it('gives every warning in words, on its page', () => {
    for (const { expected, open } of scripts) {
      const report = buildReport(open)
      // By page number: a double page's label has both numbers
      expect(report.warnings.map((w) => open.chapter.pages[w.page!.index]!.number)).toEqual(
        expected.warnings.map((w) => w.page),
      )
      // No warning left without its sentence
      for (const w of report.warnings) expect(w.text).toMatch(/\w.{10,}\./)
    }
    const conflicts = buildReport(scripts[2]!.open)
    expect(conflicts.warnings[0]!.text).toMatch(/^The heading says \d+ panels; the page has \d+\.$/)
  })

  it('lists every layout hint with its meaning, as the generated scripts expect', () => {
    for (const { expected, open } of scripts) {
      const report = buildReport(open)
      // The expected file groups the meanings of one sentence
      const grouped: { page: string; sentence: string; meaning: string[] }[] = []
      for (const h of report.hints) {
        const last = grouped[grouped.length - 1]
        if (last && last.page === h.page.label && last.sentence === h.sentence)
          last.meaning.push(h.meaning)
        else grouped.push({ page: h.page.label, sentence: h.sentence, meaning: [h.meaning] })
      }
      expect(grouped).toEqual(
        expected.hints.map((h) => ({
          page: String(h.page),
          sentence: h.sentence,
          meaning: h.meaning,
        })),
      )
    }
  })

  it('says how the shown proposal follows each hint', () => {
    const { open } = scripts[3]!
    const report = buildReport(open)
    expect(report.hints.length).toBe(18)
    expect(report.hints.every((h) => h.followed !== 'unused')).toBe(true)
    const followed = report.hints.filter((h) => h.followed === 'yes').length
    expect(report.numbers[3]).toEqual({
      value: `${followed}/18`,
      label: strings.report.numbers.hintsFollowed,
      warn: followed < 18,
    })
    // With other proposals shown, the same hints are listed; only how they are followed changes
    const other = buildReport(
      open,
      open.proposals.map((p) => ({ ...NEW_WORK, proposal: p.proposals.length - 1 })),
    )
    expect(other.hints.map((h) => h.meaning)).toEqual(report.hints.map((h) => h.meaning))
    expect(other.hints.map((h) => h.followed)).not.toEqual(report.hints.map((h) => h.followed))
  })

  it('counts what was read', () => {
    const basic = buildReport(scripts[0]!.open)
    expect(basic.numbers.slice(0, 3).map((n) => `${n.value} ${n.label}`)).toEqual([
      '9 pages',
      '27 panels',
      '28 balloons',
    ])
    expect(basic.read[0]).toBe('18 dialogues · 2 thoughts · 2 captions · 2 narrations · 4 SFX')
    const unfinished = buildReport(scripts[1]!.open)
    expect(unfinished.read).toContain(strings.report.unlabeledBalloons(1))
    expect(unfinished.read).toContain(strings.report.emptyParagraphs(3))
    const hints = buildReport(scripts[3]!.open)
    expect(hints.read[0]).toBe(strings.report.noBalloons)
  })

  it('names double pages and splashes, and the note sentences that give no hint', () => {
    const basic = buildReport(scripts[0]!.open)
    expect(basic.doubles).toContainEqual({
      page: { index: 5, label: '6–7' },
      text: strings.report.double,
    })
    expect(basic.doubles.some((d) => d.text === strings.report.splash)).toBe(true)
    const conflicts = buildReport(scripts[2]!.open)
    // 5–6 starts on an odd page; 7 is double by its line alone, on an odd page too
    expect(conflicts.doubles.filter((d) => d.text === strings.report.doubleOwnSpread)).toEqual([
      { page: { index: 4, label: '5–6' }, text: strings.report.doubleOwnSpread },
      { page: { index: 5, label: '7' }, text: strings.report.doubleOwnSpread },
    ])
    const all = scripts.flatMap((s) => buildReport(s.open).unrecognized)
    expect(all.length).toBe(
      scripts.reduce(
        (n, s) => n + s.open.chapter.pages.reduce((m, p) => m + p.unrecognizedNotes.length, 0),
        0,
      ),
    )
    expect(all.length).toBeGreaterThan(0)
  })
})
