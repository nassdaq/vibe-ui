import { chromium } from 'playwright'
import { pathToFileURL } from 'node:url'
import { writeFileSync, mkdirSync } from 'node:fs'
import { resolve } from 'node:path'

const WIDTHS = [1440, 900, 480]
const PAGES = [
  { id: 'reference', label: 'designed reference', file: 'bench/reference/index.html' },
  { id: 'candidate', label: 'archetypal AI output', file: 'bench/candidate-slop/index.html' },
]

// Runs in-page. Extracts the craft signals that separate designed from default.
function extract() {
  const vis = (e) => {
    const r = e.getBoundingClientRect()
    const s = getComputedStyle(e)
    return r.width > 1 && r.height > 1 && s.visibility !== 'hidden' && s.display !== 'none'
  }
  const all = [...document.querySelectorAll('body *')].filter(vis)
  const hasText = (e) =>
    [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim().length > 3)

  // -- alignment --
  const textEls = all.filter(hasText)
  const centered = textEls.filter((e) => getComputedStyle(e).textAlign === 'center')

  // -- section rhythm --
  const sections = [...document.querySelectorAll('main > section')]
  const pads = sections.flatMap((s) => {
    const c = getComputedStyle(s)
    return [parseFloat(c.paddingTop), parseFloat(c.paddingBottom)]
  })
  const distinctPads = [...new Set(pads.filter((p) => p > 0).map((p) => Math.round(p)))]

  // -- typography --
  const sizes = [...new Set(textEls.map((e) => Math.round(parseFloat(getComputedStyle(e).fontSize))))].sort((a, b) => a - b)
  const families = [...new Set(textEls.map((e) => getComputedStyle(e).fontFamily.split(',')[0].replace(/"/g, '').trim()))]
  const weights = [...new Set(textEls.map((e) => getComputedStyle(e).fontWeight))].sort()
  const tracking = [...new Set(textEls.map((e) => {
    const ls = getComputedStyle(e).letterSpacing
    return ls === 'normal' ? 'normal' : (parseFloat(ls) / parseFloat(getComputedStyle(e).fontSize)).toFixed(3) + 'em'
  }))]

  // -- shadow depth --
  const shadowLayers = all.map((e) => {
    const s = getComputedStyle(e).boxShadow
    return s === 'none' ? 0 : s.split(/,(?![^(]*\))/).length
  })

  // -- overlap (non-ancestor pairs with real intersection) --
  const sig = all.filter((e) => {
    const s = getComputedStyle(e)
    return s.boxShadow !== 'none' || s.borderTopWidth !== '0px' || e.tagName === 'SVG' ||
      (s.backgroundColor !== 'rgba(0, 0, 0, 0)' && e.getBoundingClientRect().height > 40)
  })
  let overlaps = 0
  for (let i = 0; i < sig.length; i++)
    for (let j = i + 1; j < sig.length; j++) {
      const a = sig[i], b = sig[j]
      if (a.contains(b) || b.contains(a)) continue
      const ra = a.getBoundingClientRect(), rb = b.getBoundingClientRect()
      const w = Math.min(ra.right, rb.right) - Math.max(ra.left, rb.left)
      const h = Math.min(ra.bottom, rb.bottom) - Math.max(ra.top, rb.top)
      if (w > 4 && h > 4) overlaps++
    }

  // -- bleed: element crosses its constraining container's edge --
  let bleeds = 0
  for (const e of all) {
    let p = e.parentElement, container = null
    while (p) {
      if (getComputedStyle(p).maxWidth !== 'none') { container = p; break }
      p = p.parentElement
    }
    if (!container) continue
    const re = e.getBoundingClientRect(), rc = container.getBoundingClientRect()
    if (re.left < rc.left - 2 || re.right > rc.right + 2) bleeds++
  }

  // -- optical exceptions: deliberate sub-grid nudges --
  let optical = 0
  for (const e of all) {
    const s = getComputedStyle(e)
    for (const prop of ['marginLeft', 'marginTop', 'top', 'textIndent']) {
      const v = parseFloat(s[prop])
      if (!isNaN(v) && v !== 0 && Math.abs(v) <= 4) optical++
    }
  }

  // -- measure (line length) of body copy --
  const paras = all.filter((e) => e.tagName === 'P' && hasText(e))
  const measures = paras.map((e) => {
    const fs = parseFloat(getComputedStyle(e).fontSize)
    return Math.round(e.getBoundingClientRect().width / (fs * 0.5))
  })

  // -- motion --
  const motion = new Set()
  for (const e of all) {
    const s = getComputedStyle(e)
    if (s.animationName !== 'none') motion.add(`${s.animationName}/${s.animationDuration}/${s.animationTimingFunction}`)
    if (s.transitionProperty !== 'all' && s.transitionDuration !== '0s')
      motion.add(`${s.transitionProperty}/${s.transitionDuration}`)
  }

  const colors = new Set()
  all.forEach((e) => {
    const s = getComputedStyle(e)
    colors.add(s.color)
    if (s.backgroundColor !== 'rgba(0, 0, 0, 0)') colors.add(s.backgroundColor)
  })

  return {
    textBlocks: textEls.length,
    centeredRatio: +(centered.length / Math.max(textEls.length, 1)).toFixed(2),
    sectionPads: distinctPads.sort((a, b) => a - b),
    rhythmDistinct: distinctPads.length,
    typeSizes: sizes,
    typeSizeCount: sizes.length,
    families,
    weights,
    tracking: tracking.filter((t) => t !== 'normal'),
    maxShadowLayers: Math.max(...shadowLayers, 0),
    overlaps,
    bleeds,
    opticalNudges: optical,
    measures: [...new Set(measures)].sort((a, b) => a - b),
    motionVariants: [...motion],
    colorCount: colors.size,
  }
}

const browser = await chromium.launch()
mkdirSync('bench/out', { recursive: true })
const results = {}

for (const p of PAGES) {
  const url = pathToFileURL(resolve(p.file)).href
  results[p.id] = { label: p.label, byWidth: {} }
  for (const w of WIDTHS) {
    const page = await browser.newPage({ viewport: { width: w, height: 900 } })
    await page.goto(url, { waitUntil: 'networkidle' })
    await page.waitForTimeout(700) // let entrance animations settle
    writeFileSync(`bench/out/${p.id}-${w}.png`, await page.screenshot({ fullPage: true }))
    results[p.id].byWidth[w] = await page.evaluate(extract)
    await page.close()
  }
}
await browser.close()

const R = results.reference.byWidth[1440]
const C = results.candidate.byWidth[1440]

const rows = [
  ['centered text ratio', R.centeredRatio, C.centeredRatio],
  ['distinct section rhythms', `${R.rhythmDistinct}  [${R.sectionPads}]`, `${C.rhythmDistinct}  [${C.sectionPads}]`],
  ['distinct type sizes', `${R.typeSizeCount}  [${R.typeSizes}]`, `${C.typeSizeCount}  [${C.typeSizes}]`],
  ['font families', R.families.join(' + '), C.families.join(' + ')],
  ['font weights', R.weights.join(','), C.weights.join(',')],
  ['tracking overrides', R.tracking.length, C.tracking.length],
  ['max shadow layers', R.maxShadowLayers, C.maxShadowLayers],
  ['element overlaps', R.overlaps, C.overlaps],
  ['container bleeds', R.bleeds, C.bleeds],
  ['optical nudges', R.opticalNudges, C.opticalNudges],
  ['body measure (ch)', R.measures.join(','), C.measures.join(',')],
  ['motion variants', R.motionVariants.length, C.motionVariants.length],
]

const pad = (s, n) => String(s).padEnd(n)
console.log('\n=== CRAFT DELTA @1440 ===\n')
console.log(pad('signal', 26) + pad('designed', 30) + 'default')
console.log('-'.repeat(86))
for (const [k, a, b] of rows) console.log(pad(k, 26) + pad(a, 30) + b)

// responsive: does rhythm survive the breakpoint?
console.log('\n=== RESPONSIVE ===\n')
for (const w of WIDTHS) {
  const r = results.reference.byWidth[w], c = results.candidate.byWidth[w]
  console.log(`${w}px  designed: ${r.typeSizeCount} sizes, ${r.rhythmDistinct} rhythms, ${r.bleeds} bleeds` +
    `   |   default: ${c.typeSizeCount} sizes, ${c.rhythmDistinct} rhythms, ${c.bleeds} bleeds`)
}

writeFileSync('bench/out/metrics.json', JSON.stringify(results, null, 2))
console.log('\nwrote bench/out/metrics.json + 6 screenshots')
