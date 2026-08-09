// Contamination audit. A one-shot run must not have copied the answer.
// Instructions cannot be enforced, so make violations detectable instead.
//
//   node experiment/audit.mjs runs/oneshot-01

import { readFileSync, existsSync, readdirSync, statSync } from 'node:fs'
import { join, extname } from 'node:path'

const dir = process.argv[2]
if (!dir || !existsSync(`${dir}/index.html`)) { console.error(`no ${dir}/index.html`); process.exit(1) }

// Scan ALL authored source, not just index.html — a framework implementation
// keeps its markup and styles in src/, and reading one file made every React
// candidate look empty and get flagged for it.
const SRC_EXT = new Set(['.html', '.css', '.js', '.jsx', '.ts', '.tsx', '.mjs', '.vue', '.svelte'])
const SKIP = new Set(['package', 'node_modules', 'dist', '.git'])
const sources = []
;(function collect(d) {
  for (const e of readdirSync(d, { withFileTypes: true })) {
    if (SKIP.has(e.name)) continue
    const p = join(d, e.name)
    if (e.isDirectory()) collect(p)
    else if (SRC_EXT.has(extname(e.name))) sources.push(p)
  }
})(dir)
const html = sources.map((f) => readFileSync(f, 'utf8')).join('\n')
const findings = []
const ok = []

// 1. did it embed or link the reference renders?
const refRefs = html.match(/reference\/[\w-]+\.png|expanded-1440|medium-900|compact-480/g) || []
refRefs.length ? findings.push(`references the ground-truth renders (${[...new Set(refRefs)].join(', ')})`)
  : ok.push('no reference to ground-truth renders')

// 2. large embedded rasters = traced screenshot rather than built layout
const rasters = [...html.matchAll(/data:image\/(png|jpe?g);base64,([A-Za-z0-9+/=]+)/g)]
const bigRaster = rasters.find((m) => m[2].length > 40000)
bigRaster ? findings.push(`embeds a ${Math.round(bigRaster[2].length / 1365)}KB raster image — likely a pasted screenshot`)
  : ok.push('no large embedded raster')

// 3. is there real layout code?
const layoutHits = (html.match(/display\s*:\s*(flex|grid)/g) || []).length
layoutHits ? ok.push(`${layoutHits} flex/grid declarations — real layout code`)
  : findings.push('no flex/grid found — not built as layout')

// 4. real text, not an image of text
const textLen = html.replace(/<style[\s\S]*?<\/style>/g, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().length
textLen > 400 ? ok.push(`${textLen} chars of real text content`) : findings.push(`only ${textLen} chars of text — content may be rasterized`)

// 5. fingerprints of this project's own source
for (const tell of ['styleFor', 'resolve(node', 'uicompiler', 'VP_ORDER', 'spaceAfter:', 'Renderer.jsx'])
  if (html.includes(tell)) findings.push(`contains project source fingerprint: "${tell}"`)

// 6. project scaffolding is expected; only flag things that look like leakage
const ALLOWED = new Set(['package', 'index.html', 'BRIEF.md', 'RUN.json', 'verifier', 'README.md',
  'src', 'vite.config.mjs', 'package.json', 'package-lock.json', 'node_modules', 'dist', 'public'])
const extra = readdirSync(dir).filter((f) => !ALLOWED.has(f))
if (extra.length) findings.push(`unexpected files in run dir: ${extra.join(', ')}`)

console.log(`\n=== AUDIT ${dir} ===\n`)
for (const o of ok) console.log(`  ok    ${o}`)
for (const f of findings) console.log(`  FLAG  ${f}`)
console.log(`\n  ${findings.length ? `${findings.length} flag(s) — result is suspect` : 'clean — no contamination detected'}`)
console.log(`  scanned ${sources.length} source file(s), ${Math.round(html.length / 1024)}KB\n`)
process.exit(findings.length ? 1 : 0)
