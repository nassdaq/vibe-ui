// UI COMPILER
// design.json  ->  package/  (the zip an agent consumes)
//
// Emits the 14 field groups the bench identified as the difference between
// designed output and default AI output. Nothing here is annotated by the
// designer — every value is read out of the document they built.

import { createServer } from 'vite'
import { chromium } from 'playwright'
import { createHash } from 'node:crypto'
import { writeFileSync, mkdirSync, readFileSync, rmSync, existsSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { resolve as R } from 'node:path'
import { resolveFonts } from './fonts.mjs'

const SRC = process.argv[2] || 'compiler/design.json'
const OUT = 'package'
// honour the document's own viewports; an imported design's base width is
// the Figma frame width, not an assumed 1440
let VIEWPORTS = { expanded: 1440, medium: 900, compact: 480 }

if (!existsSync(SRC)) {
  console.error(`no design at ${SRC}\nExport design.json from the editor, or pass a path.`)
  process.exit(1)
}
const doc = JSON.parse(readFileSync(SRC, 'utf8'))
if (doc.meta?.viewports) VIEWPORTS = doc.meta.viewports

rmSync(OUT, { recursive: true, force: true })
for (const d of ['', '/assets', '/reference']) mkdirSync(OUT + d, { recursive: true })

const sha = (b) => createHash('sha256').update(b).digest('hex')
const walk = (n, fn, parent = null, depth = 0) => {
  fn(n, parent, depth)
  ;(n.children || []).forEach((c) => walk(c, fn, n, depth + 1))
}

// ---------- assets: data URLs become real files with checksums ----------
const assets = []
let imgN = 0
walk(doc.root, (n) => {
  if (n.type !== 'image' || !n.src?.startsWith('data:')) return
  const [head, b64] = n.src.split(',')
  const ext = (head.match(/image\/(\w+)/)?.[1] || 'png').replace('jpeg', 'jpg')
  const buf = Buffer.from(b64, 'base64')
  const file = `assets/img-${++imgN}.${ext}`
  writeFileSync(`${OUT}/${file}`, buf)
  const a = { id: n.id, file, bytes: buf.length, sha256: sha(buf), alt: n.alt || '', aspect: n.aspect, fit: n.fit, focal: n.focal }
  assets.push(a)
  n._assetFile = file
})

// ---------- layout: relations only, never coordinates ----------
const layoutNode = (n) => {
  const o = { id: n.id, type: n.type, name: n.name }
  if (n.type === 'section') Object.assign(o, { padTop: n.padTop, padBottom: n.padBottom, padX: n.padX, maxWidth: n.maxWidth, background: n.background || null })
  if (n.type === 'stack' || n.type === 'row')
    Object.assign(o, {
      direction: n.direction || (n.type === 'row' ? 'row' : 'column'),
      gap: n.gap, align: n.align, justify: n.justify,
      widthMode: n.widthMode, width: n.width ?? null, ratio: n.ratio || null, wrap: !!n.wrap,
      // box properties — omitted in 0.1, so consumers had to measure them off
      // the reference renders. That made reference/ load-bearing data.
      background: n.background || null, radius: n.radius || 0, padY: n.padY || 0, padX: n.padX || 0,
    })
  if (n.type === 'image') Object.assign(o, { asset: n._assetFile || null, aspect: n.aspect, fit: n.fit, focal: n.focal, radius: n.radius, widthMode: n.widthMode, width: n.width ?? null })
  if (n.type === 'button') Object.assign(o, { padY: n.padY, padX: n.padX, radius: n.radius, background: n.background, color: n.color, href: n.href })

  // craft — the fields default AI output never produces
  const craft = {}
  if (n.spaceAfter) craft.spaceAfter = { px: n.spaceAfter, note: 'intra-stack rhythm — deliberately not the parent gap' }
  if (n.selfX && n.selfX !== 'start') craft.selfX = n.selfX
  if (n.bleed?.left || n.bleed?.right) craft.bleed = { ...n.bleed, note: 'element intentionally escapes the container edge' }
  if (n.pull?.top || n.pull?.left) craft.overlap = { ...n.pull, note: 'negative margin creating deliberate overlap' }
  if (n.nudge?.x || n.nudge?.y) craft.opticalOffset = { ...n.nudge, intentional: true, note: 'DO NOT normalize to the spacing scale' }
  if (n.z) craft.z = n.z
  if (Object.keys(craft).length) o.craft = craft

  if (n.children?.length) o.children = n.children.map(layoutNode)
  return o
}

// ---------- typography ----------
const type = []
walk(doc.root, (n) => {
  if (n.type !== 'text' && n.type !== 'button') return
  type.push({
    id: n.id, role: n.role || 'button', family: n.family, fontSize: n.fontSize,
    fontWeight: n.fontWeight, lineHeight: n.lineHeight ?? null,
    tracking: n.tracking ? `${n.tracking}em` : '0',
    measure: n.measure ? `${n.measure}ch` : null,
    align: n.align || 'left', color: n.color, italic: !!n.italic,
    ...(n.gradient ? { gradient: n.gradient, gradientNote: 'paint as background-image and clip to the glyphs; color is transparent' } : {}),
    // the renderer uppercases the eyebrow role; if that is not stated here the
    // consumer can only discover it by looking at the reference image
    textTransform: n.role === 'eyebrow' ? 'uppercase' : 'none',
  })
})
const sizes = [...new Set(type.map((t) => t.fontSize))].sort((a, b) => a - b)
const families = [...new Set(type.map((t) => t.family))]

// ---------- spacing rhythm: enumerated, NOT a scale ----------
const rhythm = []
walk(doc.root, (n) => {
  if (n.type === 'section' && n.id !== 'root') rhythm.push({ id: n.id, name: n.name, padTop: n.padTop, padBottom: n.padBottom })
})
const gaps = []
walk(doc.root, (n) => {
  if (n.gap != null) gaps.push(n.gap)
  // gaps introduced by viewport overrides belong in the inventory too
  for (const ov of Object.values(n.responsive || {})) if (ov.gap != null) gaps.push(ov.gap)
})

// ---------- color / effects ----------
const colors = new Set()
const effects = []
walk(doc.root, (n) => {
  ;[n.color, n.background].forEach((c) => c && colors.add(c))
  if (n.shadow?.length || n.radius)
    effects.push({ id: n.id, radius: n.radius ?? null, shadow: n.shadow || [], layers: (n.shadow || []).length })
})

// ---------- content: verbatim, plus what is deliberately absent ----------
const content = []
walk(doc.root, (n) => {
  if (n.type === 'text' || n.type === 'button')
    content.push({
      id: n.id, role: n.role || 'button',
      text: n.runs?.length ? n.runs.map((r) => r.text).join('') : n.text,
      chars: (n.runs?.length ? n.runs.map((r) => r.text).join('') : n.text || '').length,
      ...(n.runs?.length ? { runs: n.runs } : {}),
    })
})

// ---------- responsive: only what the designer actually changed ----------
const responsive = {}
for (const vp of ['medium', 'compact']) {
  const list = []
  walk(doc.root, (n) => {
    const ov = n.responsive?.[vp]
    if (ov && Object.keys(ov).length) list.push({ id: n.id, name: n.name, changes: ov })
  })
  responsive[vp] = { width: VIEWPORTS[vp], overrides: list }
}

// ---------- write ----------
const files = {
  'layout.json': { root: layoutNode(doc.root) },
  'type.json': { families, sizeScale: sizes, nodes: type },
  'spacing.json': { sectionRhythm: rhythm, distinctRhythms: [...new Set(rhythm.flatMap((r) => [r.padTop, r.padBottom]))].sort((a, b) => a - b), flexGaps: [...new Set(gaps)].sort((a, b) => a - b) },
  'color.json': { palette: [...colors] },
  'effects.json': { nodes: effects, maxShadowLayers: Math.max(0, ...effects.map((e) => e.layers)) },
  'motion.json': { motion: doc.motion || [], intentionalAbsence: !(doc.motion || []).length },
  'responsive.json': {
    cascade: 'mobile-first: compact inherits medium inherits base. Apply in that order.',
    breakpoints: 'Apply each override at `@media (max-width: <width>px)`, inclusive of the stated width, emitted in descending width order.',
    ...responsive,
  },
  'content.json': { nodes: content, absent: ['no section subtitles beyond those listed', 'no elements other than those in layout.json'] },
  'assets.json': { assets },
}
for (const [f, data] of Object.entries(files)) writeFileSync(`${OUT}/${f}`, JSON.stringify(data, null, 2))

// ---------- fonts: package the bytes, or say plainly that we could not ----------
mkdirSync('editor/public', { recursive: true })
const fontWeights = [...new Set(type.map((t) => t.fontWeight).filter(Boolean))]
const { manifest: fontManifest, packageCss, devCss } =
  await resolveFonts({ families, weights: fontWeights, outDirs: [OUT, 'editor/public'] })
files['fonts.json'] = fontManifest
writeFileSync(`${OUT}/fonts.json`, JSON.stringify(fontManifest, null, 2))
writeFileSync(`${OUT}/fonts.css`, packageCss || '/* no packaged faces — see fonts.json for the families you must have installed */\n')
writeFileSync('editor/public/fonts.css', devCss)

// ---------- reference render: same Renderer as the canvas ----------
writeFileSync('editor/public/design.json', JSON.stringify(doc))

// own port — the editor dev server may already hold the configured one
const server = await createServer({ configFile: 'vite.config.mjs', logLevel: 'error', server: { port: 5198, strictPort: false } })
await server.listen()
const port = server.httpServer.address().port
// Measure our own render. layout.json states INTENT; resolved.json states what
// that intent computed to. Blind reproduction fails without this — box model,
// ratio track widths and flipped-axis alignment are not recoverable from intent.
function measure() {
  const out = {}
  for (const el of document.querySelectorAll('[data-node-id]')) {
    const r = el.getBoundingClientRect()
    const s = getComputedStyle(el)
    const n = (v) => +parseFloat(v).toFixed(2)
    out[el.dataset.nodeId] = {
      x: n(r.x), y: n(r.y + window.scrollY), w: n(r.width), h: n(r.height),
      boxSizing: s.boxSizing,
      padding: [s.paddingTop, s.paddingRight, s.paddingBottom, s.paddingLeft].map(n),
      margin: [s.marginTop, s.marginRight, s.marginBottom, s.marginLeft].map(n),
      display: s.display,
      ...(s.display.includes('grid') ? { gridTemplateColumns: s.gridTemplateColumns } : {}),
      ...(s.display.includes('flex') ? { flexDirection: s.flexDirection, alignItems: s.alignItems, justifyContent: s.justifyContent } : {}),
      ...(s.maxWidth !== 'none' ? { maxWidthPx: n(s.maxWidth) } : {}),
      // Emit line-height honestly. Substituting the element height when the
      // computed value is `normal` produces a number that is not a line-height
      // at all; contentH gives the consumer what it actually needs.
      ...(el.matches('h1,h2,h3,p,a') ? {
        fontSize: n(s.fontSize),
        lineHeight: s.lineHeight,
        contentH: n(r.height - parseFloat(s.paddingTop) - parseFloat(s.paddingBottom)
          - parseFloat(s.borderTopWidth) - parseFloat(s.borderBottomWidth)),
      } : {}),
    }
  }
  return out
}

const browser = await chromium.launch()
const shots = {}
const resolved = {}
for (const [vp, w] of Object.entries(VIEWPORTS)) {
  const page = await browser.newPage({ viewport: { width: w, height: 900 }, deviceScaleFactor: 2 })
  await page.goto(`http://localhost:${port}/reference.html?vp=${vp}`, { waitUntil: 'networkidle' })
  await page.waitForTimeout(400)
  const buf = await page.screenshot({ fullPage: true })
  writeFileSync(`${OUT}/reference/${vp}-${w}.png`, buf)
  shots[vp] = { file: `reference/${vp}-${w}.png`, width: w, sha256: sha(buf) }
  resolved[vp] = { viewportWidth: w, pageHeight: await page.evaluate(() => document.documentElement.scrollHeight), nodes: await page.evaluate(measure) }
  await page.close()
}
files['resolved.json'] = {
  note: 'Authoritative computed geometry, measured from the reference render. layout.json states intent; this states what it resolved to. If your implementation disagrees with these boxes, your implementation is wrong.',
  ...resolved,
}
writeFileSync(`${OUT}/resolved.json`, JSON.stringify(files['resolved.json'], null, 2))
await browser.close()
await server.close()

const checksums = {}
for (const f of Object.keys(files)) checksums[f] = sha(readFileSync(`${OUT}/${f}`))
writeFileSync(`${OUT}/manifest.json`, JSON.stringify({
  spec: 'uicp/0.1',
  compiledFrom: SRC,
  project: doc.meta?.name || 'Untitled',
  viewports: VIEWPORTS,
  capabilities: ['relational-layout', 'optical-offsets', 'container-bleed', 'overlap', 'layered-shadow', 'per-viewport-overrides', 'verbatim-content', 'resolved-geometry'],
  reference: shots,
  checksums,
}, null, 2))

writeFileSync(`${OUT}/SKILL.md`, readFileSync('compiler/SKILL.template.md', 'utf8'))

try {
  // zip -r UPDATES an existing archive rather than replacing it, so a previous
  // compile's files survive inside the new one. A package that silently carries
  // another design's fonts and assets is not a package.
  rmSync('package.zip', { force: true })
  execFileSync('zip', ['-qr', 'package.zip', OUT])
  console.log('zipped -> package.zip')
} catch { console.log('(zip CLI unavailable — package/ directory written)') }

console.log(`\ncompiled ${SRC} -> ${OUT}/`)
console.log(`  type sizes      ${sizes.length}  [${sizes}]`)
console.log(`  families        ${families.join(' + ')}`)
console.log(`  rhythms         ${files['spacing.json'].distinctRhythms.length}  [${files['spacing.json'].distinctRhythms}]`)
console.log(`  shadow layers   ${files['effects.json'].maxShadowLayers}`)
console.log(`  assets          ${assets.length}`)
console.log(`  overrides       medium ${responsive.medium.overrides.length} / compact ${responsive.compact.overrides.length}`)
console.log(`  reference       ${Object.keys(shots).length} renders`)
