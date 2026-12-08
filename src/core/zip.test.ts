import { describe, expect, it } from 'vitest'
import { writeZip } from '../../scripts/docx.ts'
import { listZip, readZipEntry, ZipError } from './zip.ts'

const text = (bytes: Uint8Array) => new TextDecoder().decode(bytes)

/** A ZIP with one stored (uncompressed) entry, as some tools write them. */
function storedZip(name: string, content: string): Uint8Array {
  const n = new TextEncoder().encode(name)
  const data = new TextEncoder().encode(content)
  const out = new Uint8Array(30 + n.length + data.length + 46 + n.length + 22)
  const v = new DataView(out.buffer)
  v.setUint32(0, 0x04034b50, true)
  v.setUint32(18, data.length, true)
  v.setUint32(22, data.length, true)
  v.setUint16(26, n.length, true)
  out.set(n, 30)
  out.set(data, 30 + n.length)
  const c = 30 + n.length + data.length
  v.setUint32(c, 0x02014b50, true)
  v.setUint32(c + 20, data.length, true)
  v.setUint32(c + 24, data.length, true)
  v.setUint16(c + 28, n.length, true)
  out.set(n, c + 46)
  const e = c + 46 + n.length
  v.setUint32(e, 0x06054b50, true)
  v.setUint16(e + 8, 1, true)
  v.setUint16(e + 10, 1, true)
  v.setUint32(e + 12, 46 + n.length, true)
  v.setUint32(e + 16, c, true)
  return out
}

describe('listZip and readZipEntry', () => {
  it('reads deflated entries', async () => {
    const bytes = writeZip([
      ['a.xml', '<a/>'],
      ['folder/b.xml', 'è'.repeat(1000)],
    ])
    const entries = listZip(bytes)
    expect([...entries.keys()]).toEqual(['a.xml', 'folder/b.xml'])
    expect(text(await readZipEntry(bytes, entries.get('a.xml')!))).toBe('<a/>')
    expect(text(await readZipEntry(bytes, entries.get('folder/b.xml')!))).toBe('è'.repeat(1000))
  })

  it('reads stored entries', async () => {
    const bytes = storedZip('x.txt', 'plain')
    expect(text(await readZipEntry(bytes, listZip(bytes).get('x.txt')!))).toBe('plain')
  })

  it('finds the end record behind an archive comment', async () => {
    const zip = writeZip([['a.xml', '<a/>']])
    const comment = new TextEncoder().encode('a comment')
    const bytes = new Uint8Array(zip.length + comment.length)
    bytes.set(zip)
    bytes.set(comment, zip.length)
    new DataView(bytes.buffer).setUint16(zip.length - 2, comment.length, true)
    expect(text(await readZipEntry(bytes, listZip(bytes).get('a.xml')!))).toBe('<a/>')
  })

  it('reads an archive that is a view on a larger buffer', async () => {
    const zip = writeZip([['a.xml', '<a/>']])
    const larger = new Uint8Array(zip.length + 10)
    larger.set(zip, 5)
    const bytes = larger.subarray(5, 5 + zip.length)
    expect(text(await readZipEntry(bytes, listZip(bytes).get('a.xml')!))).toBe('<a/>')
  })

  it('tells a non-ZIP file, an OLE file and a damaged entry apart', async () => {
    const code = (f: () => unknown) => {
      try {
        f()
      } catch (e) {
        return e instanceof ZipError ? e.code : 'other'
      }
    }
    expect(code(() => listZip(new TextEncoder().encode('just some text')))).toBe('not-zip')
    expect(code(() => listZip(new Uint8Array(0)))).toBe('not-zip')
    // A ZIP cut short starts like one, without its directory at the end
    const whole = writeZip([['a.xml', 'x'.repeat(5000)]])
    expect(code(() => listZip(whole.slice(0, whole.length / 2)))).toBe('damaged')
    const ole = new Uint8Array(512)
    ole.set([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1])
    expect(code(() => listZip(ole))).toBe('ole')

    const bytes = writeZip([['a.xml', 'x'.repeat(5000)]])
    const entry = listZip(bytes).get('a.xml')!
    const cut = { ...entry, compressedSize: entry.compressedSize - 4 }
    await expect(readZipEntry(bytes, cut)).rejects.toMatchObject({ code: 'damaged' })
    await expect(readZipEntry(bytes, { ...entry, method: 12 })).rejects.toThrow('compression 12')
  })
})
