// Reads files out of a ZIP archive, which is what a DOCX file is. Only what DOCX files need:
// stored or deflated entries, no encryption, no archives over 4 GB. Inflating uses
// `DecompressionStream`, which webviews and Node both have.

export type ZipErrorCode =
  /** Not a ZIP archive at all. */
  | 'not-zip'
  /** An OLE compound file: a Word 97–2003 `.doc`, or a DOCX protected by a password. */
  | 'ole'
  /** A ZIP archive Breakdown can't read, or a damaged one. */
  | 'damaged'

export class ZipError extends Error {
  readonly code: ZipErrorCode

  constructor(code: ZipErrorCode, message: string) {
    super(message)
    this.name = 'ZipError'
    this.code = code
  }
}

export type ZipEntry = {
  name: string
  method: number
  compressedSize: number
  size: number
  /** Where the entry's local header starts. */
  offset: number
}

const END_OF_CENTRAL_DIRECTORY = 0x06054b50
const CENTRAL_FILE_HEADER = 0x02014b50
const LOCAL_FILE_HEADER = 0x04034b50
const OLE_SIGNATURE = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]

/** The entries of the archive, by name. */
export function listZip(bytes: Uint8Array): Map<string, ZipEntry> {
  if (OLE_SIGNATURE.every((b, i) => bytes[i] === b))
    throw new ZipError('ole', 'An OLE compound file (a .doc, or a DOCX with a password)')
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)

  // The end record is the last thing in the file, followed by a comment of up to 64 KB
  let end = -1
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 22 - 0xffff); i--) {
    if (view.getUint32(i, true) === END_OF_CENTRAL_DIRECTORY) {
      end = i
      break
    }
  }
  if (end < 0) {
    // A ZIP cut short (a copy or a sync stopped halfway) still starts like one
    if (bytes.length >= 4 && view.getUint32(0, true) === LOCAL_FILE_HEADER)
      throw new ZipError('damaged', 'A ZIP archive cut short')
    throw new ZipError('not-zip', 'Not a ZIP archive')
  }

  const count = view.getUint16(end + 10, true)
  let p = view.getUint32(end + 16, true)
  if (count === 0xffff || p === 0xffffffff)
    throw new ZipError('damaged', 'ZIP64 archives are not supported')

  const entries = new Map<string, ZipEntry>()
  const decoder = new TextDecoder()
  for (let i = 0; i < count; i++) {
    if (p + 46 > bytes.length || view.getUint32(p, true) !== CENTRAL_FILE_HEADER)
      throw new ZipError('damaged', 'Damaged ZIP central directory')
    const nameLength = view.getUint16(p + 28, true)
    const name = decoder.decode(bytes.subarray(p + 46, p + 46 + nameLength))
    entries.set(name, {
      name,
      method: view.getUint16(p + 10, true),
      compressedSize: view.getUint32(p + 20, true),
      size: view.getUint32(p + 24, true),
      offset: view.getUint32(p + 42, true),
    })
    p += 46 + nameLength + view.getUint16(p + 30, true) + view.getUint16(p + 32, true)
  }
  return entries
}

/** The uncompressed content of an entry. */
export async function readZipEntry(bytes: Uint8Array, entry: ZipEntry): Promise<Uint8Array> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const h = entry.offset
  if (h + 30 > bytes.length || view.getUint32(h, true) !== LOCAL_FILE_HEADER)
    throw new ZipError('damaged', `Damaged ZIP entry ${entry.name}`)
  if (view.getUint16(h + 6, true) & 1)
    throw new ZipError('damaged', `Encrypted ZIP entry ${entry.name}`)
  // Sizes come from the central directory: the local header may leave them at zero
  const start = h + 30 + view.getUint16(h + 26, true) + view.getUint16(h + 28, true)
  if (start + entry.compressedSize > bytes.length)
    throw new ZipError('damaged', `Truncated ZIP entry ${entry.name}`)
  const data = bytes.slice(start, start + entry.compressedSize)

  if (entry.method === 0) return data
  if (entry.method !== 8)
    throw new ZipError('damaged', `Unsupported ZIP compression ${entry.method} in ${entry.name}`)
  try {
    const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'))
    const out = new Uint8Array(await new Response(stream).arrayBuffer())
    if (out.length !== entry.size) throw new Error('wrong size')
    return out
  } catch {
    throw new ZipError('damaged', `Damaged ZIP entry ${entry.name}`)
  }
}
