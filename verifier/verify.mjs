// VERIFIER
// Compares a candidate implementation against a compiled package.
//
//   node verifier/verify.mjs --candidate reference         (positive control)
//   node verifier/verify.mjs --candidate bench/candidate-slop/index.html
//   node verifier/verify.mjs --candidate http://localhost:3000
//
// Pixel deviation alone rewards the wrong implementations, so every compiler
// field gets its own check. Exit code is non-zero if any hard check fails.

import { chromium } from 'playwright'
import { createServer } from 'vite'
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs'
import { pathToFileURL, fileURLToPath } from 'node:url'
import { resolve as R } from 'node:path'

const arg = (k, d) => { const i = process.argv.indexOf(k); return i > -1 ? process.argv[i + 1] : d }
const PKG = arg('--package', 'package')
const CAND = arg('--candidate', 'reference')
const PIXEL_TOLERANCE = +arg('--tolerance', '2.0')   // % of pixels allowed to differ

const read = (f) => JSON.parse(readFileSync(`${PKG}/${f}`, 'utf8'))
const manifest = read('manifest.json')
const type = read('type.json')
const spacing = read('spacing.json')
const effects = read('effects.json')
const content = read('content.json')
const motion = read('motion.json')
const layout = read('layout.json')

// craft expectations pulled straight out of layout.json
const craft = { bleed: 0, overlap: 0, opticalOffset: 0, spaceAfter: 0 }
;(function walk(n) {
  for (const k of Object.keys(craft)) if (n.craft?.[k]) craft[k]++
  ;(n.children || []).forEach(walk)
})(layout.root)

mkdirSync('verifier/out', { recursive: true })

// ---------- in-page pixel diff (no image deps) ----------
const diffPage = async (page, refDataUrl, candDataUrl) =>
  page.evaluate(async ([a, b]) => {
    const load = (u) => new Promise((res) => { const i = new Image(); i.onload = () => res(i); i.src = u })
    const [A, B] = await Promise.all([load(a), load(b)])
    const w = Math.max(A.width, B.width), h = Math.max(A.height, B.height)
    const draw = (img) => {
      const c = document.createElement('canvas'); c.width = w; c.height = h
      const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, w, h); x.drawImage(img, 0, 0)
      return x.getImageData(0, 0, w, h).data
    }
    const da = draw(A), db = draw(B)
    const out = document.createElement('canvas'); out.width = w; out.height = h
    const ox = out.getContext('2d'); const od = ox.createImageData(w, h)
    let differing = 0
    for (let i = 0; i < da.length; i += 4) {
      const d = Math.abs(da[i] - db[i]) + Math.abs(da[i + 1] - db[i + 1]) + Math.abs(da[i + 2] - db[i + 2])
      const bad = d > 36
      if (bad) differing++
      od.data[i] = bad ? 255 : da[i]
      od.data[i + 1] = bad ? 0 : da[i + 1]
      od.data[i + 2] = bad ? 0 : da[i + 2]
      od.data[i + 3] = bad ? 255 : 55
    }
    ox.putImageData(od, 0, 0)
    return { w, h, refH: A.height, candH: B.height, differing, pct: +((differing / (w * h)) * 100).toFixed(2), png: out.toDataURL('image/png') }
  }, [refDataUrl, candDataUrl])

// ---------- candidate metric extraction ----------
function probe() {
  const vis = (e) => { const r = e.getBoundingClientRect(); return r.width > 1 && r.height > 1 }
  const all = [...document.querySelectorAll('body *')].filter(vis)
  const txt = all.filter((e) => [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim().length > 2))
  const cs = (e) => getComputedStyle(e)

  const sections = [...document.querySelectorAll('section')]
  const pads = sections.flatMap((s) => [parseFloat(cs(s).paddingTop), parseFloat(cs(s).paddingBottom)])
    .filter((p) => p > 0).map(Math.round)

  let bleeds = 0, overlaps = 0, optical = 0, spaceAfter = 0
  for (const e of all) {
    const s = cs(e)
    const ml = parseFloat(s.marginLeft), mr = parseFloat(s.marginRight), mt = parseFloat(s.marginTop)
    const mb = parseFloat(s.marginBottom)
    if (ml < -8 || mr < -8) bleeds++
    if (mt < -8) overlaps++
    if (mb > 0) spaceAfter++

    // Optical offset = the element is displaced from its layout position.
    // Check the OUTCOME, not the mechanism: `position:relative` + left/top and
    // `transform: translate()` are both valid, and transform is arguably better
    // since it is paint-only. Asserting one mechanism produces false failures.
    let displaced = false
    for (const p of ['left', 'top', 'textIndent']) {
      const v = parseFloat(s[p])
      if (!isNaN(v) && v !== 0 && Math.abs(v) <= 24) displaced = true
    }
    if (s.transform && s.transform !== 'none') {
      const m = s.transform.match(/matrix\(([^)]+)\)/)
      if (m) {
        const p = m[1].split(',').map(parseFloat)
        const [tx, ty] = [p[4], p[5]]
        if ((Math.abs(tx) > 0.1 && Math.abs(tx) <= 24) || (Math.abs(ty) > 0.1 && Math.abs(ty) <= 24)) displaced = true
      }
    }
    if (displaced) optical++
  }

  const shadowLayers = Math.max(0, ...all.map((e) => {
    const s = cs(e).boxShadow
    return s === 'none' ? 0 : s.split(/,(?![^(]*\))/).length
  }))

  const motion = new Set()
  for (const e of all) {
    const s = cs(e)
    if (s.animationName !== 'none') motion.add(s.animationName)
    if (s.transitionDuration !== '0s' && s.transitionProperty !== 'none') motion.add('transition:' + s.transitionProperty)
  }

  return {
    sizes: [...new Set(txt.map((e) => +parseFloat(cs(e).fontSize).toFixed(1)))].sort((a, b) => a - b),
    families: [...new Set(txt.map((e) => cs(e).fontFamily.split(',')[0].replace(/["']/g, '').trim()))],
    weights: [...new Set(txt.map((e) => cs(e).fontWeight))],
    trackingCount: txt.filter((e) => cs(e).letterSpacing !== 'normal' && parseFloat(cs(e).letterSpacing) !== 0).length,
    centeredRatio: +(txt.filter((e) => cs(e).textAlign === 'center').length / Math.max(txt.length, 1)).toFixed(2),
    pads: [...new Set(pads)].sort((a, b) => a - b),
    bleeds, overlaps, optical, spaceAfter, shadowLayers,
    motion: [...motion],
    headings: document.querySelectorAll('h1,h2,h3,h4').length,
    text: document.body.innerText.replace(/\s+/g, ' ').trim(),
  }
}

// ---------- run ----------
let server = null, base = null
if (CAND === 'reference') {
  // own port — the editor dev server may already hold the configured one
  server = await createServer({ configFile: 'vite.config.mjs', logLevel: 'error', server: { port: 5199, strictPort: false } })
  await server.listen()
  base = `http://localhost:${server.httpServer.address().port}/reference.html`
}
const candUrl = (vp) =>
  CAND === 'reference' ? `${base}?vp=${vp}`
    : /^https?:/.test(CAND) ? CAND
      : pathToFileURL(R(CAND)).href

const browser = await chromium.launch()
const findings = []
const shots = []
let probeData = null

for (const [vp, meta] of Object.entries(manifest.reference)) {
  const page = await browser.newPage({ viewport: { width: meta.width, height: 900 }, deviceScaleFactor: 2 })
  await page.goto(candUrl(vp), { waitUntil: 'networkidle' })
  await page.waitForTimeout(600)

  const candBuf = await page.screenshot({ fullPage: true })
  const refBuf = readFileSync(`${PKG}/${meta.file}`)
  const d = await diffPage(page,
    'data:image/png;base64,' + refBuf.toString('base64'),
    'data:image/png;base64,' + candBuf.toString('base64'))

  writeFileSync(`verifier/out/diff-${vp}.png`, Buffer.from(d.png.split(',')[1], 'base64'))
  shots.push({ vp, width: meta.width, pct: d.pct, refH: d.refH, candH: d.candH })

  if (d.pct > PIXEL_TOLERANCE)
    findings.push({ severity: 'fail', check: 'visual', vp, msg: `${d.pct}% of pixels deviate (tolerance ${PIXEL_TOLERANCE}%)` })
  const hDelta = Math.abs(d.refH - d.candH) / d.refH
  if (hDelta > 0.05)
    findings.push({ severity: 'fail', check: 'visual', vp, msg: `page height off by ${(hDelta * 100).toFixed(0)}% (${d.candH} vs ${d.refH})` })

  if (vp === 'expanded') probeData = await page.evaluate(probe)
  await page.close()
}
await browser.close()
if (server) await server.close()

// ---------- semantic checks ----------
const P = probeData
const fail = (check, msg) => findings.push({ severity: 'fail', check, msg })
const warn = (check, msg) => findings.push({ severity: 'warn', check, msg })

// type
const missingSizes = type.sizeScale.filter((s) => !P.sizes.some((c) => Math.abs(c - s) < 0.6))
if (missingSizes.length) fail('type', `${missingSizes.length}/${type.sizeScale.length} specified sizes absent: ${missingSizes.join(', ')}`)
const missingFams = type.families.filter((f) => !P.families.includes(f))
if (missingFams.length) fail('type', `font families not applied: ${missingFams.join(', ')}`)
const specTracking = type.nodes.filter((n) => n.tracking !== '0').length
if (specTracking && P.trackingCount < specTracking) warn('type', `${specTracking} nodes specify tracking, ${P.trackingCount} found`)

// spacing rhythm
const missingPads = spacing.distinctRhythms.filter((r) => r > 0 && !P.pads.some((c) => Math.abs(c - r) <= 2))
if (missingPads.length) fail('spacing', `section rhythm flattened — missing ${missingPads.join(', ')}px (found ${P.pads.join(', ') || 'none'})`)

// effects
if (effects.maxShadowLayers > P.shadowLayers)
  fail('effects', `shadow flattened: ${effects.maxShadowLayers} layers specified, ${P.shadowLayers} rendered`)

// craft
if (craft.bleed && !P.bleeds) fail('craft', `${craft.bleed} bleed(s) specified, none implemented`)
if (craft.overlap && !P.overlaps) fail('craft', `${craft.overlap} overlap(s) specified, none implemented`)
if (craft.opticalOffset && !P.optical) fail('craft', `${craft.opticalOffset} optical offset(s) specified, none implemented — likely normalized away`)
if (craft.spaceAfter && !P.spaceAfter) fail('craft', `intra-stack rhythm specified on ${craft.spaceAfter} node(s), none implemented`)

// motion
if (motion.intentionalAbsence && P.motion.length)
  fail('motion', `package specifies no motion; candidate adds ${P.motion.length}: ${P.motion.slice(0, 3).join(', ')}`)

// content verbatim
const norm = (s) => s.replace(/[‘’“”"']/g, '"').replace(/\s+/g, ' ').trim().toLowerCase()
const haystack = norm(P.text)
const missingCopy = content.nodes.filter((n) => n.text && n.text.length > 6 && !haystack.includes(norm(n.text)))
if (missingCopy.length) fail('content', `${missingCopy.length}/${content.nodes.length} strings not verbatim, e.g. "${missingCopy[0].text.slice(0, 46)}…"`)
const expectedHeadings = content.nodes.filter((n) => ['display', 'h2', 'h3'].includes(n.role)).length
if (P.headings > expectedHeadings) warn('content', `${P.headings} headings rendered, ${expectedHeadings} specified — extra scaffolding added`)

// alignment
const specCentered = type.nodes.filter((n) => n.align === 'center').length / Math.max(type.nodes.length, 1)
if (P.centeredRatio - specCentered > 0.3) fail('layout', `${Math.round(P.centeredRatio * 100)}% of text centred, spec says ${Math.round(specCentered * 100)}%`)

// ---------- report ----------
const fails = findings.filter((f) => f.severity === 'fail')
const warns = findings.filter((f) => f.severity === 'warn')

console.log(`\n=== VERIFY  ${CAND}  vs  ${PKG} ===\n`)
for (const s of shots)
  console.log(`  ${s.vp.padEnd(9)} ${String(s.width).padEnd(5)} pixel deviation ${String(s.pct).padStart(6)}%   height ${s.candH} vs ${s.refH}`)
console.log()
if (!findings.length) console.log('  no findings — candidate conforms\n')
for (const f of findings)
  console.log(`  ${f.severity === 'fail' ? 'FAIL' : 'warn'}  ${(f.check + (f.vp ? `/${f.vp}` : '')).padEnd(16)} ${f.msg}`)

console.log(`\n  ${fails.length} failures, ${warns.length} warnings`)

writeFileSync('verifier/out/report.json', JSON.stringify({ candidate: CAND, package: PKG, shots, findings, craftExpected: craft, probe: P }, null, 2))
writeFileSync('verifier/out/report.html', `<!doctype html><meta charset=utf8>
<style>body{font:14px/1.6 ui-sans-serif,system-ui;margin:40px;max-width:1100px;color:#16151a}
h1{font-size:22px}code{background:#f3f0eb;padding:1px 5px;border-radius:3px}
.f{border-left:3px solid #b4232a;padding:6px 12px;margin:6px 0;background:#fff5f5}
.w{border-left:3px solid #c98a00;padding:6px 12px;margin:6px 0;background:#fffaf0}
img{max-width:100%;border:1px solid #e4e0da;margin:8px 0}</style>
<h1>Verify — ${CAND}</h1>
<p><b>${fails.length}</b> failures, <b>${warns.length}</b> warnings</p>
${findings.map((f) => `<div class="${f.severity === 'fail' ? 'f' : 'w'}"><code>${f.check}${f.vp ? '/' + f.vp : ''}</code> ${f.msg}</div>`).join('')}
${shots.map((s) => `<h3>${s.vp} · ${s.width} — ${s.pct}% deviation</h3><img src="diff-${s.vp}.png">`).join('')}`)

console.log('  wrote verifier/out/report.html\n')
process.exit(fails.length ? 1 : 0)
