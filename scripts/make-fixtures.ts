// Writes the test scripts to fixtures/generated/, each with a JSON file of what a correct parser
// must find in it. Run with `pnpm fixtures`. The scripts themselves are in fixtures.ts.

import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { writeDocx } from './docx.ts'
import { fixtureScripts } from './fixtures.ts'

const root = join(dirname(fileURLToPath(import.meta.url)), '..', 'fixtures', 'generated')
mkdirSync(root, { recursive: true })
for (const script of fixtureScripts()) {
  const name = script.expected.file
  writeFileSync(join(root, name), writeDocx(script))
  writeFileSync(
    join(root, name.replace(/\.docx$/, '.expected.json')),
    JSON.stringify(script.expected, null, 2) + '\n',
  )
  const t = script.expected.totals
  console.log(`${name}: ${t.pages} pages, ${t.panels} panels, ${t.balloons} balloons`)
}
