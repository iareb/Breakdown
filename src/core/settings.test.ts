import { describe, expect, it } from 'vitest'
import { DEFAULT_LAYOUT_OPTIONS, type LayoutOptions } from './layout.ts'
import { GUTTER, inRange, isDefault, MARGIN, readSettings, writeSettings } from './settings.ts'

const changed: LayoutOptions = {
  margin: 15,
  gutter: 2.5,
  useShots: false,
  shotWeights: { ...DEFAULT_LAYOUT_OPTIONS.shotWeights, 'PRIMO PIANO': 2, TOTALE: 0 },
}

describe('settings', () => {
  it('come back as they were written', () => {
    expect(readSettings(writeSettings(changed))).toEqual(changed)
    expect(readSettings(writeSettings(DEFAULT_LAYOUT_OPTIONS))).toEqual(DEFAULT_LAYOUT_OPTIONS)
  })

  it('write only what differs from the defaults', () => {
    expect(writeSettings(DEFAULT_LAYOUT_OPTIONS)).toBe('{}')
    expect(JSON.parse(writeSettings({ ...DEFAULT_LAYOUT_OPTIONS, margin: 12 }))).toEqual({
      margin: 12,
    })
    expect(JSON.parse(writeSettings(changed)).shotWeights).toEqual({ 'PRIMO PIANO': 2, TOTALE: 0 })
    expect(isDefault(DEFAULT_LAYOUT_OPTIONS)).toBe(true)
    expect(isDefault(changed)).toBe(false)
  })

  it('fall back to the defaults, one value at a time', () => {
    for (const text of [null, '', 'not json', 'null', '3', '[]', '{"shotWeights":null}'])
      expect(readSettings(text)).toEqual(DEFAULT_LAYOUT_OPTIONS)
    const partly = readSettings(
      '{"margin":"wide","gutter":6,"useShots":1,"shotWeights":{"TOTALE":-1,"UNKNOWN":2,"DAL BASSO":"x"}}',
    )
    expect(partly).toEqual({
      ...DEFAULT_LAYOUT_OPTIONS,
      gutter: 6,
      shotWeights: { ...DEFAULT_LAYOUT_OPTIONS.shotWeights, TOTALE: -1 },
    })
  })

  it('stay in their ranges, on their steps', () => {
    expect(inRange(500, MARGIN)).toBe(20)
    expect(inRange(-5, MARGIN)).toBe(4)
    expect(inRange(3.3, GUTTER)).toBe(3.5)
    expect(inRange(NaN, GUTTER)).toBeNull()
    expect(readSettings('{"shotWeights":{"TOTALE":9}}').shotWeights.TOTALE).toBe(2)
  })
})
