import { describe, expect, it } from 'vitest'
import { writeDocx } from '../../scripts/docx.ts'
import { fixtureScripts } from '../../scripts/fixtures.ts'
import { openScript } from '../core/load.ts'
import { NEW_WORK } from '../core/reload.ts'
import { pageDetails } from './details.ts'
import { buildReport } from './report.ts'

const scripts = await Promise.all(
  fixtureScripts().map(async (s) => ({
    expected: s.expected,
    open: await openScript(writeDocx(s), s.expected.file, null),
  })),
)

describe('pageDetails', () => {
  it('gives each page its own hints, shots and warnings, and leaves none out', () => {
    for (const { expected, open } of scripts) {
      const report = buildReport(open)
      const all = open.chapter.pages.map((_, i) => pageDetails(open, report, i))
      all.forEach((d, i) => {
        const hints = d.reasons.filter((r) => r.kind === 'hint')
        expect(hints.map((h) => h.sentence)).toEqual(
          open.chapter.pages[i]!.hints.map((h) => h.sentence),
        )
        // A panel alone on its page is neither larger nor smaller than another
        const shots = open.chapter.pages[i]!.panels.length > 1 ? open.proposals[i]!.shots : []
        expect(d.reasons.length - hints.length).toBe(shots.length)
      })
      expect(all.flatMap((d) => d.warnings)).toHaveLength(
        expected.warnings.filter((w) => w.page != null).length,
      )
    }
  })

  it('says how the proposal shown follows the hints, so another proposal can change it', () => {
    const { open } = scripts[3]!
    const followed = (n: number) => {
      const report = buildReport(
        open,
        open.proposals.map((p) => ({
          ...NEW_WORK,
          proposal: Math.max(0, Math.min(n, p.proposals.length - 1)),
        })),
      )
      return open.chapter.pages.map((_, i) =>
        pageDetails(open, report, i).reasons.map((r) => (r.kind === 'hint' ? r.followed : null)),
      )
    }
    expect(followed(23)).not.toEqual(followed(0))
  })

  it('says which shots made a panel larger or smaller', () => {
    const shots = scripts.flatMap(({ open }) => {
      const report = buildReport(open)
      return open.chapter.pages.flatMap((_, i) =>
        pageDetails(open, report, i).reasons.filter((r) => r.kind === 'shot'),
      )
    })
    expect(shots.some((r) => r.larger)).toBe(true)
    expect(shots.some((r) => !r.larger)).toBe(true)
    for (const r of shots) {
      expect(r.text).toMatch(r.larger ? /^panel \d+ a bit larger$/ : /^panel \d+ a bit smaller$/)
      expect(r.source).toMatch(r.larger ? /weight \+\d/ : /weight −\d/)
    }
  })

  it('keeps every note, with whether its sentences were read as layout', () => {
    for (const { open } of scripts) {
      const report = buildReport(open)
      open.chapter.pages.forEach((page, i) => {
        const { notes } = pageDetails(open, report, i)
        expect(notes.map((n) => n.text)).toEqual(page.notes)
        expect(notes.every((n) => n.read === 'yes')).toBe(page.unrecognizedNotes.length === 0)
      })
    }
  })
})
