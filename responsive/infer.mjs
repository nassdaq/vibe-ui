// RESPONSIVE INFERENCE
//
// Figma carries no reflow information, so this is the one step in the pipeline
// with no input. Rather than guess, render the BASE design at each target width
// with no overrides applied, measure what actually breaks, and propose fixes
// from the observed failures.
//
//   node responsive/infer.mjs compiler/design.json            propose + list questions
//   node responsive/infer.mjs compiler/design.json --strip    ignore existing overrides
//   node responsive/infer.mjs compiler/design.json --apply    write proposals in
//
// Every proposal is either `auto` (structurally forced, no judgement) or `ask`
// (a real design decision). The count of `ask` items is the designer tax.

import { createServer } from 'vite'
import { chromium } from 'playwright'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'

const SRC = process.argv[2] || 'compiler/design.json'
const STRIP = process.argv.includes('--strip')
const APPLY = process.argv.includes('--apply')
const TARGETS = { medium: 900, compact: 480 }
const MIN_TEXT_COL = 200        // below this a text column is unreadable
const BIG_TYPE = 36             // display-scale threshold

const doc = JSON.parse(readFileSync(SRC, 'utf8'))
const walk = (n, fn, parent = null) => { fn(n, parent); (n.children || []).forEach((c) => walk(c, fn, n)) }

const index = {}
walk(doc.root, (n, p) => { index[n.id] = { node: n, parent: p } })

// Base-only copy: strip overrides so we can observe unassisted behaviour.
const probeDoc = JSON.parse(JSON.stringify(doc))
walk(probeDoc.root, (n) => { n.responsive = {} })

mkdirSync('editor/public', { recursive: true })
writeFileSync('editor/public/design.json', JSON.stringify(probeDoc))

function measure() {
  const out = {}
  for (const el of document.querySelectorAll('[data-node-id]')) {
    const r = el.getBoundingClientRect()
    const s = getComputedStyle(el)
    out[el.dataset.nodeId] = {
      x: +r.x.toFixed(1), right: +r.right.toFixed(1), w: +r.width.toFixed(1), h: +r.height.toFixed(1),
      fontSize: parseFloat(s.fontSize) || 0,
      hasText: !!el.textContent?.trim().length,
    }
  }
  return { nodes: out, docW: document.documentElement.clientWidth, scrollW: document.documentElement.scrollWidth }
}

const server = await createServer({ configFile: 'vite.config.mjs', logLevel: 'error', server: { port: 5197, strictPort: false } })
await server.listen()
const port = server.httpServer.address().port
const browser = await chromium.launch()

const observed = {}
for (const [vp, w] of Object.entries(TARGETS)) {
  const page = await browser.newPage({ viewport: { width: w, height: 900 } })
  // vp=expanded renders BASE props at the narrow width — i.e. no reflow rules
  await page.goto(`http://localhost:${port}/reference.html?vp=expanded`, { waitUntil: 'networkidle' })
  await page.waitForTimeout(300)
  observed[vp] = await page.evaluate(measure)
  await page.close()
}
await browser.close()
await server.close()

// ---------- rules ----------
const proposals = []
const add = (vp, id, patch, kind, why, question) =>
  proposals.push({ vp, id, name: index[id]?.node.name || id, patch, kind, why, question })

for (const [vp, w] of Object.entries(TARGETS)) {
  const { nodes } = observed[vp]
  const seenStack = new Set()

  for (const [id, m] of Object.entries(nodes)) {
    const entry = index[id]
    if (!entry) continue
    const n = entry.node

    // 1. horizontal overflow from a container bleed -> clamp to the gutter
    if ((n.bleed?.left || n.bleed?.right) && m.right > w + 2) {
      const section = (function up(e) { return !e ? null : e.node.type === 'section' ? e.node : up(index[e.parent?.id]) })(entry)
      const gutter = section?.padX ?? 32
      add(vp, id, { bleed: { left: n.bleed.left ? gutter : 0, right: n.bleed.right ? gutter : 0 } }, 'auto',
        `bleeds to ${m.right}px at ${w}px viewport`, null)
    }

    // 2. a multi-column row whose children are squeezed -> stack
    if ((n.type === 'row' || n.direction === 'row') && (n.children || []).length > 1 && !seenStack.has(id)) {
      const kids = n.children.map((c) => nodes[c.id]).filter(Boolean)
      const squeezed = kids.filter((k) => k.hasText && k.w < MIN_TEXT_COL)
      const overflows = kids.some((k) => k.right > w + 2)
      if (squeezed.length || overflows) {
        seenStack.add(id)
        add(vp, id, { direction: 'column', ratio: '', align: 'stretch' }, 'auto',
          squeezed.length ? `${squeezed.length} column(s) under ${MIN_TEXT_COL}px` : 'columns overflow the viewport', null)
        // overlap into a neighbouring column is meaningless once stacked
        for (const c of n.children)
          if (c.pull?.left) add(vp, c.id, { pull: { top: c.pull.top, left: 0 } }, 'auto',
            'parent stacks, so there is no adjacent column to overlap', null)
      }
    }

    // 2b. a ratio row that did NOT break structurally. At 900px a 7:5 split is
    // still readable, so nothing forces a stack — but designers usually stack
    // anyway because the columns feel cramped. That is taste, not geometry, so
    // it must be asked rather than silently skipped or silently applied.
    if (n.ratio && !seenStack.has(id) && (n.children || []).length > 1) {
      const kids = n.children.map((c) => nodes[c.id]).filter(Boolean)
      const narrowest = Math.min(...kids.map((k) => k.w))
      add(vp, id, { direction: 'column', ratio: '', align: 'stretch' }, 'ask',
        `${n.ratio} split still fits (narrowest column ${Math.round(narrowest)}px)`,
        `"${n.name}" still fits at ${w}px — stack it anyway, or keep the ${n.ratio} split?`)
    }

    // 3. display type too large for the viewport -> step down (a judgement)
    if (m.fontSize >= BIG_TYPE && m.fontSize > w / 16) {
      const ratio = vp === 'medium' ? 0.68 : 0.55
      add(vp, id, { fontSize: +(n.fontSize * ratio).toFixed(0) }, 'ask',
        `${m.fontSize}px type at ${w}px viewport`,
        `Step "${(n.text || n.name).slice(0, 34)}" down to ${Math.round(n.fontSize * ratio)}px at ${w}px, or keep ${n.fontSize}px?`)
    }

    // 4. heavy section rhythm on a small screen -> compress (a judgement)
    if (n.type === 'section' && vp === 'compact' && (n.padTop + n.padBottom) > 140) {
      add(vp, id, { padTop: Math.round(n.padTop * 0.7), padBottom: Math.round(n.padBottom * 0.7) }, 'ask',
        `${n.padTop}/${n.padBottom}px rhythm at 480px`,
        `Compress "${n.name}" rhythm to ${Math.round(n.padTop * 0.7)}/${Math.round(n.padBottom * 0.7)} at 480px, or keep it generous?`)
    }

    // 5. fixed width wider than the available content box -> must shrink
    if (n.widthMode === 'fixed' && n.width && m.right > w + 2) {
      add(vp, id, { width: Math.round(w * 0.75) }, 'ask',
        `fixed ${n.width}px overflows`,
        `Shrink "${n.name}" to ${Math.round(w * 0.75)}px at ${w}px, or let it fill?`)
    }
  }
}

// ---------- report ----------
const auto = proposals.filter((p) => p.kind === 'auto')
const ask = proposals.filter((p) => p.kind === 'ask')

console.log(`\n=== RESPONSIVE INFERENCE  ${SRC} ===\n`)
console.log(`base overflow: medium scrollW ${observed.medium.scrollW} vs 900, compact ${observed.compact.scrollW} vs 480\n`)
for (const p of proposals)
  console.log(`  ${p.kind === 'auto' ? 'AUTO' : 'ASK '}  ${p.vp.padEnd(8)} ${p.id.padEnd(12)} ${JSON.stringify(p.patch)}\n        ${p.why}`)

// One question per node per decision, not per viewport — "what does the hero do
// on small screens" is a single designer decision that answers both.
const grouped = new Map()
for (const p of ask) {
  const key = `${p.id}/${Object.keys(p.patch).sort().join(',')}`
  if (!grouped.has(key)) grouped.set(key, { ...p, viewports: [] })
  grouped.get(key).viewports.push(p.vp)
}

console.log(`\n  ${auto.length} inferred automatically`)
console.log(`  ${grouped.size} require a decision  <-- the designer tax`)
console.log(`  (${ask.length} override fields, collapsed into ${grouped.size} questions)\n`)
if (grouped.size) {
  console.log('  Questions:')
  ;[...grouped.values()].forEach((q, i) =>
    console.log(`   ${i + 1}. [${q.viewports.join('+')}] ${q.question}`))
  console.log()
}

// ---------- accuracy vs hand-authored, when --strip ----------
if (STRIP) {
  const handAuthored = []
  walk(doc.root, (n) => {
    for (const [vp, ov] of Object.entries(n.responsive || {}))
      for (const k of Object.keys(ov)) handAuthored.push(`${vp}/${n.id}/${k}`)
  })
  const inferred = new Set(proposals.flatMap((p) => Object.keys(p.patch).map((k) => `${p.vp}/${p.id}/${k}`)))
  const hit = handAuthored.filter((h) => inferred.has(h))
  console.log(`  vs hand-authored: ${hit.length}/${handAuthored.length} fields recovered`)
  const missed = handAuthored.filter((h) => !inferred.has(h))
  if (missed.length) console.log(`  missed: ${missed.join(', ')}`)
  console.log()
}

if (APPLY) {
  for (const p of proposals) {
    const n = index[p.id]?.node
    if (!n) continue
    n.responsive = n.responsive || {}
    n.responsive[p.vp] = { ...(n.responsive[p.vp] || {}), ...p.patch }
  }
  writeFileSync(SRC, JSON.stringify(doc, null, 2))
  console.log(`  applied ${proposals.length} override(s) -> ${SRC}\n`)
}
