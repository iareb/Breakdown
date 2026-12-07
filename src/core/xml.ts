// A small XML reader for the parts of a DOCX file. The core runs without a DOM (and so without
// DOMParser), so this builds a plain tree: elements with their namespace, attributes and
// children. It handles what Word writes (namespaces, entities, CDATA, comments, processing
// instructions) and nothing it doesn't, such as DTDs with entity declarations.

export type XmlAttribute = { ns: string; name: string; value: string }

export type XmlElement = {
  /** The namespace URI, `''` when there is none. */
  ns: string
  /** The local name, without prefix. */
  name: string
  attributes: XmlAttribute[]
  children: XmlNode[]
}

/** An element, or text with its entities already decoded. */
export type XmlNode = XmlElement | string

export class XmlError extends Error {
  constructor(message: string, offset: number) {
    super(`${message} (at character ${offset})`)
    this.name = 'XmlError'
  }
}

const XML_NS = 'http://www.w3.org/XML/1998/namespace'

const ENTITIES: Record<string, string> = { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" }

function decodeEntities(text: string, offset: number): string {
  if (!text.includes('&')) return text
  return text.replace(/&([^;&\s]*);?/g, (match, ref: string) => {
    if (!match.endsWith(';')) throw new XmlError(`Unterminated entity "${match}"`, offset)
    if (ref.startsWith('#')) {
      const code = ref[1] === 'x' ? parseInt(ref.slice(2), 16) : parseInt(ref.slice(1), 10)
      if (!Number.isInteger(code) || code < 0 || code > 0x10ffff)
        throw new XmlError(`Bad character reference "${match}"`, offset)
      return String.fromCodePoint(code)
    }
    const value = ENTITIES[ref]
    if (value === undefined) throw new XmlError(`Unknown entity "${match}"`, offset)
    return value
  })
}

const NAME = /[^\s/>=]+/y
const ATTRIBUTE = /\s*([^\s/>=]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/y
const TAG_END = /\s*(\/?)>/y

type Open = { element: XmlElement; qname: string; scope: Map<string, string> }

/** Parses an XML document and returns its root element. Throws `XmlError` if it is malformed. */
export function parseXml(text: string): XmlElement {
  let root: XmlElement | null = null
  const stack: Open[] = []
  let scope = new Map<string, string>([['xml', XML_NS]])
  let pos = 0

  const appendText = (value: string) => {
    const top = stack[stack.length - 1]
    if (top) {
      const children = top.element.children
      const last = children[children.length - 1]
      if (typeof last === 'string') children[children.length - 1] = last + value
      else children.push(value)
    } else if (value.trim() !== '') {
      throw new XmlError('Text outside the root element', pos)
    }
  }

  const resolve = (qname: string, map: Map<string, string>, isAttribute: boolean) => {
    const colon = qname.indexOf(':')
    if (colon < 0) return { ns: isAttribute ? '' : (map.get('') ?? ''), name: qname }
    const prefix = qname.slice(0, colon)
    const ns = map.get(prefix)
    if (ns === undefined) throw new XmlError(`Undeclared namespace prefix "${prefix}"`, pos)
    return { ns, name: qname.slice(colon + 1) }
  }

  while (pos < text.length) {
    const lt = text.indexOf('<', pos)
    if (lt < 0) {
      appendText(decodeEntities(text.slice(pos), pos))
      break
    }
    if (lt > pos) appendText(decodeEntities(text.slice(pos, lt), pos))
    pos = lt

    if (text.startsWith('<?', pos)) {
      const end = text.indexOf('?>', pos)
      if (end < 0) throw new XmlError('Unterminated processing instruction', pos)
      pos = end + 2
    } else if (text.startsWith('<!--', pos)) {
      const end = text.indexOf('-->', pos)
      if (end < 0) throw new XmlError('Unterminated comment', pos)
      pos = end + 3
    } else if (text.startsWith('<![CDATA[', pos)) {
      const end = text.indexOf(']]>', pos)
      if (end < 0) throw new XmlError('Unterminated CDATA section', pos)
      appendText(text.slice(pos + 9, end))
      pos = end + 3
    } else if (text.startsWith('<!', pos)) {
      // A DOCTYPE without an internal subset; one with entity declarations is not supported
      const end = text.indexOf('>', pos)
      if (end < 0 || text.slice(pos, end).includes('[')) throw new XmlError('Unsupported DTD', pos)
      pos = end + 1
    } else if (text.startsWith('</', pos)) {
      NAME.lastIndex = pos + 2
      const match = NAME.exec(text)
      const end = text.indexOf('>', pos)
      const open = stack.pop()
      if (!match || end < 0) throw new XmlError('Malformed closing tag', pos)
      if (!open || open.qname !== match[0])
        throw new XmlError(`Closing tag </${match[0]}> does not match`, pos)
      if (text.slice(NAME.lastIndex, end).trim() !== '')
        throw new XmlError('Malformed closing tag', pos)
      scope = stack.length ? stack[stack.length - 1].scope : new Map([['xml', XML_NS]])
      pos = end + 1
    } else {
      NAME.lastIndex = pos + 1
      const match = NAME.exec(text)
      if (!match) throw new XmlError('Malformed tag', pos)
      const qname = match[0]
      pos = NAME.lastIndex

      const raw: [string, string][] = []
      for (;;) {
        ATTRIBUTE.lastIndex = pos
        const a = ATTRIBUTE.exec(text)
        if (!a) break
        raw.push([a[1], decodeEntities(a[2] ?? a[3], pos)])
        pos = ATTRIBUTE.lastIndex
      }
      TAG_END.lastIndex = pos
      const end = TAG_END.exec(text)
      if (!end) throw new XmlError(`Malformed tag <${qname}>`, pos)
      pos = TAG_END.lastIndex

      let elementScope = scope
      for (const [name, value] of raw) {
        if (name === 'xmlns' || name.startsWith('xmlns:')) {
          if (elementScope === scope) elementScope = new Map(scope)
          elementScope.set(name === 'xmlns' ? '' : name.slice(6), value)
        }
      }
      const attributes: XmlAttribute[] = []
      for (const [name, value] of raw) {
        if (name === 'xmlns' || name.startsWith('xmlns:')) continue
        attributes.push({ ...resolve(name, elementScope, true), value })
      }
      const element: XmlElement = {
        ...resolve(qname, elementScope, false),
        attributes,
        children: [],
      }

      const parent = stack[stack.length - 1]
      if (parent) parent.element.children.push(element)
      else if (root) throw new XmlError('More than one root element', pos)
      else root = element

      if (end[1] !== '/') {
        stack.push({ element, qname, scope: elementScope })
        scope = elementScope
      }
    }
  }

  if (stack.length) throw new XmlError(`Unclosed element <${stack[stack.length - 1].qname}>`, pos)
  if (!root) throw new XmlError('No root element', pos)
  return root
}

/** The value of an attribute, or `null` when the element doesn't have it. */
export function attribute(element: XmlElement, ns: string, name: string): string | null {
  for (const a of element.attributes) if (a.name === name && a.ns === ns) return a.value
  return null
}

/** The child elements, without the text between them. */
export function elements(element: XmlElement): XmlElement[] {
  return element.children.filter((c): c is XmlElement => typeof c !== 'string')
}

/** The bytes of an XML part as text: UTF-8, or UTF-16 when the part starts with its mark. */
export function decodeXml(bytes: Uint8Array): string {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes)
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder('utf-16be').decode(bytes)
  return new TextDecoder('utf-8').decode(bytes)
}
