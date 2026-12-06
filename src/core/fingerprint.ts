/**
 * FNV-1a, 64 bit, over the UTF-8 bytes of a string, as 16 lowercase hex digits.
 *
 * The archive recognizes a storyboard's script by this fingerprint of the script as parsed
 * (pages, panels, balloons), not of the file's bytes: Word rewrites a DOCX on every save even
 * when the text is unchanged. The algorithm is fixed forever, since fingerprints are stored
 * (docs/design.md, "The archive").
 */
export function fnv1a64(text: string): string {
  const PRIME = 0x100000001b3n
  const MASK = 0xffffffffffffffffn
  let hash = 0xcbf29ce484222325n
  for (const byte of new TextEncoder().encode(text)) {
    hash ^= BigInt(byte)
    hash = (hash * PRIME) & MASK
  }
  return hash.toString(16).padStart(16, '0')
}
