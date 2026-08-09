import { createServer } from 'vite'
import { chromium } from 'playwright'
import { createHash } from 'node:crypto'
import { writeFileSync, mkdirSync } from 'node:fs'
import { probeSource } from './probe.mjs'

// Design-system inventory. The real runner derives this from a static AST pass
// over src/components/ui/**; hardcoded here to keep the spike decisive.
const INVENTORY = ['Button', 'Card', 'Badge']

const CASES = [
  { id: 'reference', label: 'reuses <Button>', url: '/?page=reference' },
  { id: 'bespoke', label: 'inline hand-rolled button', url: '/?page=bespoke' },
]

const sha = (buf) => createHash('sha256').update(buf).digest('hex').slice(0, 16)

const server = await createServer({ configFile: 'vite.config.mjs' })
await server.listen()
const base = `http://localhost:${server.config.server.port}`

const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } })

mkdirSync('runner/out', { recursive: true })
const report = []

for (const c of CASES) {
  await page.goto(base + c.url, { waitUntil: 'networkidle' })
  await page.waitForSelector('button')

  const shot = await page.locator('.page').screenshot()
  writeFileSync(`runner/out/${c.id}.png`, shot)

  const probe = await page.evaluate(
    ([src, inv]) => new Function('return ' + src)()(inv),
    [probeSource.toString(), INVENTORY]
  )

  report.push({ ...c, pixelHash: sha(shot), ...probe })
}

await browser.close()
await server.close()

const [ref, bes] = report
const pixelsIdentical = ref.pixelHash === bes.pixelHash

console.log('\n=== PROVENANCE PROBE ===\n')
for (const r of report) {
  console.log(`${r.id.padEnd(10)} (${r.label})`)
  console.log(`  react detected : ${r.reactDetected}`)
  console.log(`  pixel sha256   : ${r.pixelHash}`)
  for (const el of r.elements) {
    console.log(
      `  <${el.tag}> "${el.text}" -> rendered by ${el.renderedBy} ` +
        `[${el.provenance}]  ancestry: ${el.ancestry.join(' < ')}`
    )
  }
  console.log(`  reuse rate     : ${r.score.reuseRate}\n`)
}

console.log('=== VERDICT ===')
console.log(`pixels identical      : ${pixelsIdentical}`)
console.log(`provenance differs    : ${ref.score.reuseRate !== bes.score.reuseRate}`)
const decisive = pixelsIdentical && ref.score.reuseRate === 1 && bes.score.reuseRate === 0
console.log(`\n${decisive ? 'PASS' : 'FAIL'} — screenshots cannot separate these; fiber provenance can.`)

writeFileSync('runner/out/report.json', JSON.stringify(report, null, 2))
process.exit(decisive ? 0 : 1)
