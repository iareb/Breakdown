import { describe, expect, it } from 'vitest'
import { fnv1a64 } from './fingerprint.ts'

describe('fnv1a64', () => {
  it('matches the reference values of FNV-1a 64', () => {
    expect(fnv1a64('')).toBe('cbf29ce484222325')
    expect(fnv1a64('a')).toBe('af63dc4c8601ec8c')
    expect(fnv1a64('foobar')).toBe('85944171f73967e8')
  })

  it('hashes UTF-8 bytes, so accented text is stable across platforms', () => {
    expect(fnv1a64('è')).toBe(fnv1a64('è'))
    expect(fnv1a64('è')).not.toBe(fnv1a64('è'))
  })

  it('always gives 16 hex digits', () => {
    for (const s of ['', 'PAGINA 1', 'Pannello 2: CAMPO LUNGO']) {
      expect(fnv1a64(s)).toMatch(/^[0-9a-f]{16}$/)
    }
  })
})
