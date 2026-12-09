import { describe, expect, it } from 'vitest'
import { writeDocx } from '../../scripts/docx.ts'
import { fixtureScripts } from '../../scripts/fixtures.ts'
import { borders } from '../core/tree.ts'
import { moveBorder } from '../core/edit.ts'
import { openScript } from '../core/load.ts'
import { NEW_WORK } from '../core/reload.ts'
import { shownLayout } from '../core/work.ts'
import { buildReport } from './report.ts'
import { drawSheets, pageMarks, spreadsView } from './sheets.ts'

const [basic, , conflicts, hints] = await Promise.all(
  fixtureScripts().map((s) => openScript(writeDocx(s), s.expected.file, null)),
)

describe('drawSheets', () => {
  it('draws every page with panels, and finds its first and last panel on the sheet', () => {
    for (const script of [basic!, conflicts!, hints!]) {
      const sheets = drawSheets(script, 'structure')
      expect(sheets).toHaveLength(script.chapter.pages.length)
      for (const sheet of sheets) {
        const page = script.chapter.pages[sheet.index]!
        expect(sheet.w).toBe(page.double ? 420 : 210)
        if (!page.panels.length) {
          expect(sheet.shapes).toBeNull()
          continue
        }
        expect(sheet.shapes!.length).toBeGreaterThan(0)
        for (const r of [sheet.first!, sheet.last!]) {
          expect(r.x).toBeGreaterThanOrEqual(0)
          expect(r.x + r.w).toBeLessThanOrEqual(sheet.w)
          expect(r.y + r.h).toBeLessThanOrEqual(sheet.h)
        }
        if (page.panels.length === 1) expect(sheet.first).toEqual(sheet.last)
      }
    }
  })
})

describe('pageMarks', () => {
  it('marks double pages, hints and warnings on their pages', () => {
    for (const script of [basic!, conflicts!, hints!]) {
      const report = buildReport(script)
      const marks = pageMarks(script, report)
      const count = (re: RegExp) =>
        marks.flat().reduce((n, m) => n + (re.test(m.text) ? Number(m.text.slice(2)) : 0), 0)
      expect(count(/^✎/)).toBe(report.hints.length)
      expect(count(/^⚠/)).toBe(report.warnings.filter((w) => w.page).length)
      script.chapter.pages.forEach((page, i) => {
        expect(marks[i]!.some((m) => m.text === 'double')).toBe(page.double)
        expect(marks[i]!.some((m) => m.text === 'splash')).toBe(page.splash)
      })
    }
  })

  it('says how many hints the proposal shown leaves unfollowed', () => {
    const report = buildReport(hints!)
    const unfollowed = report.hints.filter((h) => h.followed === 'no' || h.followed === 'partly')
    const marked = pageMarks(hints!, report)
      .flat()
      .filter((m) => m.tone === 'warn' && / not followed$/.test(m.text))
      .reduce((n, m) => n + parseInt(m.text), 0)
    expect(marked).toBe(unfollowed.length)
  })
})

describe('spreadsView', () => {
  it('names each spread and its empty sides', () => {
    // Pages 1–5, the double page 6–7, then 8–10
    const view = spreadsView(basic!)
    expect(view.spreads.map((s) => s.label)).toEqual([
      'Pages · | 1',
      'Pages 2 | 3',
      'Pages 4 | 5',
      'Double page 6–7',
      'Pages 8 | 9',
      'Pages 10 | ·',
    ])
    expect(view.spreads[0]!.sides[0]).toEqual({ kind: 'blank', text: 'inside cover' })
    expect(view.spreads[5]!.sides[1]).toEqual({ kind: 'blank', text: 'inside back cover' })
    expect(view.spreads.map((s) => s.turn)).toEqual([true, true, true, true, true, false])
    expect(view.spreads.some((s) => s.notPrinted)).toBe(false)
  })

  it('flags a double page that starts on an odd page, and names missing pages', () => {
    const view = spreadsView(conflicts!)
    // 5–6, and 7 (double by its line only)
    expect(view.spreads.filter((s) => s.notPrinted).map((s) => s.label)).toEqual([
      'Double page 5–6',
      'Double page 7',
    ])
    const blanks = view.spreads.flatMap((s) => s.sides).filter((s) => s.kind === 'blank')
    // Page 4 alone on its spread: the double page 5–6 can't start on its right
    expect(view.spreads[2]!.sides[1]).toEqual({ kind: 'blank', text: 'empty' })
    for (const b of blanks)
      expect(b.text).toMatch(/^(inside (back )?cover|empty|page \d+ missing)$/)
  })
})

describe('a page edited by the user', () => {
  const script = hints!
  const { tree, inner, gutter } = shownLayout(script, 1)!
  const edge = borders(tree, inner, gutter)[0]!
  const layout = moveBorder(tree, edge.path, edge.i, -60, inner, gutter)
  const work = script.chapter.pages.map((_, i) => (i === 1 ? { ...NEW_WORK, layout } : NEW_WORK))

  it('is drawn with its layout, and the others as before', () => {
    const before = drawSheets(script, 'structure')
    const after = drawSheets(script, 'structure', work)
    after.forEach((sheet, i) => {
      if (i === 1) expect(sheet.shapes).not.toEqual(before[i]!.shapes)
      else expect(sheet).toEqual(before[i])
    })
  })

  it('is marked, and judged on its own layout', () => {
    const report = buildReport(script, work)
    const marks = pageMarks(script, report, work)
    marks.forEach((m, i) => expect(m.some((x) => x.text === 'edited')).toBe(i === 1))
    const followed = (r: typeof report) =>
      r.hints.filter((h) => h.page.index === 1).map((h) => h.followed)
    // Panel 1 is no longer two thirds of the page
    expect(followed(report)).not.toEqual(followed(buildReport(script)))
    expect(report.hints.filter((h) => h.page.index !== 1)).toEqual(
      buildReport(script).hints.filter((h) => h.page.index !== 1),
    )
  })
})
