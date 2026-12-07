import { describe, expect, it } from 'vitest'
import { attribute, decodeXml, elements, parseXml, XmlError } from './xml.ts'

const W = 'urn:w'
const R = 'urn:r'

describe('parseXml', () => {
  it('resolves prefixes, the default namespace and unprefixed attributes', () => {
    const root = parseXml(
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n` +
        `<w:doc xmlns:w="${W}" xmlns="${R}"><w:p w:val="a" plain="b"/><item/></w:doc>`,
    )
    expect(root).toMatchObject({ ns: W, name: 'doc' })
    const [p, item] = elements(root)
    expect(p).toMatchObject({ ns: W, name: 'p' })
    expect(attribute(p, W, 'val')).toBe('a')
    expect(attribute(p, '', 'plain')).toBe('b')
    expect(attribute(p, W, 'plain')).toBeNull()
    expect(item).toMatchObject({ ns: R, name: 'item' })
  })

  it('scopes a prefix to the element that declares it', () => {
    const root = parseXml(`<a:x xmlns:a="urn:1"><a:y xmlns:a="urn:2"><a:z/></a:y><a:z/></a:x>`)
    const [y, z] = elements(root)
    expect(elements(y)[0].ns).toBe('urn:2')
    expect(z.ns).toBe('urn:1')
  })

  it('decodes entities and character references, in text and attributes', () => {
    const root = parseXml(`<t a="&quot;x&quot; &amp; y">&lt;&gt;&amp;&apos;&#233;&#x2019;</t>`)
    expect(attribute(root, '', 'a')).toBe('"x" & y')
    expect(root.children).toEqual(["<>&'é’"])
  })

  it('keeps CDATA and spaces, skips comments and processing instructions', () => {
    const root = parseXml(`<t xml:space="preserve"> a <!-- no --><![CDATA[<b> & ]]><?pi x?> c </t>`)
    expect(root.children).toEqual([' a <b> &  c '])
    expect(attribute(root, 'http://www.w3.org/XML/1998/namespace', 'space')).toBe('preserve')
  })

  it('accepts single quotes and spaces around attributes', () => {
    const root = parseXml(`<t  a = 'one'\n b="two" ></t >`)
    expect(root.attributes.map((a) => a.value)).toEqual(['one', 'two'])
  })

  it.each([
    ['<a><b></a></b>', 'does not match'],
    ['<a><b>', 'Unclosed'],
    ['<x:a/>', 'Undeclared namespace prefix'],
    ['<a>&nbsp;</a>', 'Unknown entity'],
    ['<a>&amp</a>', 'Unterminated entity'],
    ['<a/><b/>', 'More than one root'],
    ['text', 'Text outside'],
    ['<!-- only -->', 'No root'],
    ['<a b="1></a>', 'Malformed tag'],
  ])('refuses %s', (xml, message) => {
    expect(() => parseXml(xml)).toThrow(XmlError)
    expect(() => parseXml(xml)).toThrow(message)
  })
})

describe('decodeXml', () => {
  it('reads UTF-8, and UTF-16 when the part starts with its byte order mark', () => {
    expect(decodeXml(new TextEncoder().encode('<a>è</a>'))).toBe('<a>è</a>')
    const utf16 = new Uint8Array([0xff, 0xfe, 0x3c, 0, 0x61, 0, 0x2f, 0, 0x3e, 0])
    expect(decodeXml(utf16)).toBe('<a/>')
  })
})
