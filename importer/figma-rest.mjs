// FIGMA REST -> DOCUMENT MODEL
//
// REST rather than the MCP on purpose: the MCP demands an edit seat (a View
// seat cannot read its own team library), while a personal access token reads
// any file the user can open. Same design, no seat gate.
//
// Auto-layout frames map almost one to one. Frames without it fall through to
// the geometry pass, because most real files are drawn, not laid out.

import { inferLayout } from './geometry.mjs'

const API = 'https://api.figma.com/v1'

export function parseFigmaUrl(url) {
  const m = url.match(/figma\.com\/(?:design|file)\/([0-9a-zA-Z]{22,128})\/[^?]*(?:\?.*node-id=([0-9]+[:-][0-9]+))?/)
  if (!m) throw new Error(`not a Figma design URL: ${url}`)
  if (!m[2]) throw new Error('URL has no node-id — open the frame in Figma and copy the link to it')
  return { fileKey: m[1], nodeId: m[2].replace('-', ':') }
}

const hex = (c) => c ? '#' + [c.r, c.g, c.b].map((v) => Math.round(v * 255).toString(16).padStart(2, '0')).join('') : ''
const solidFill = (n) => {
  const f = (n.fills || []).find((f) => f.type === 'SOLID' && f.visible !== false)
  return f ? hex(f.color) : ''
}
const hasImageFill = (n) => (n.fills || []).some((f) => f.type === 'IMAGE' && f.visible !== false)

// Gradient text is everywhere in this genre and a solid-fill reader returns
// nothing for it. Defaulting that to black paints an invisible headline on a
// dark hero — the failure looks like a missing node rather than a wrong colour.
const rgba = (c) => `rgba(${Math.round(c.r * 255)},${Math.round(c.g * 255)},${Math.round(c.b * 255)},${(c.a ?? 1).toFixed(3)})`
const gradientOf = (n) => {
  const f = (n.fills || []).find((f) => /GRADIENT_(LINEAR|RADIAL)/.test(f.type) && f.visible !== false)
  if (!f) return ''
  const stops = (f.gradientStops || []).map((s) => `${rgba(s.color)} ${(s.position * 100).toFixed(1)}%`).join(', ')
  if (f.type === 'GRADIENT_RADIAL') return `radial-gradient(circle, ${stops})`
  const [a, b] = f.gradientHandlePositions || []
  const deg = a && b ? (Math.atan2(b.x - a.x, -(b.y - a.y)) * 180 / Math.PI + 360) % 360 : 180
  return `linear-gradient(${deg.toFixed(1)}deg, ${stops})`
}

const ALIGN = { MIN: 'flex-start', CENTER: 'center', MAX: 'flex-end', BASELINE: 'baseline', SPACE_BETWEEN: 'space-between' }
const TEXT_ALIGN = { LEFT: 'left', CENTER: 'center', RIGHT: 'right', JUSTIFIED: 'left' }

const shadowsOf = (n) => (n.effects || [])
  .filter((e) => e.type === 'DROP_SHADOW' && e.visible !== false)
  .map((e) => ({ x: Math.round(e.offset?.x || 0), y: Math.round(e.offset?.y || 0), blur: Math.round(e.radius || 0), spread: Math.round(e.spread || 0), color: `rgba(${Math.round(e.color.r * 255)},${Math.round(e.color.g * 255)},${Math.round(e.color.b * 255)},${(e.color.a ?? 1).toFixed(2)})` }))

const BASE = () => ({
  bleed: { left: 0, right: 0 }, nudge: { x: 0, y: 0 }, pull: { top: 0, left: 0 },
  spaceAfter: 0, selfX: 'start', z: 0, shadow: [], responsive: {}, children: [],
})

// Figma node -> a box the geometry pass understands
const toBox = (n) => {
  const b = n.absoluteBoundingBox || { x: 0, y: 0, width: 0, height: 0 }
  const kind = n.type === 'TEXT' ? 'text' : hasImageFill(n) || n.type === 'VECTOR' ? 'image' : 'rect'
  const box = { id: n.id.replace(/[:;]/g, '_'), name: n.name, x: b.x, y: b.y, w: b.width, h: b.height, kind }
  if (kind === 'text') Object.assign(box, {
    text: n.characters || '', fontSize: Math.round(n.style?.fontSize || 16),
    fontWeight: n.style?.fontWeight || 400, family: n.style?.fontFamily || 'Inter',
    lineHeight: n.style?.lineHeightPx && n.style?.fontSize ? +(n.style.lineHeightPx / n.style.fontSize).toFixed(3) : 1.4,
    color: solidFill(n) || '', gradient: gradientOf(n),
  })
  else Object.assign(box, { background: solidFill(n), gradient: gradientOf(n), radius: Math.round(n.cornerRadius || 0) })
  return box
}

function convert(n, stats) {
  const base = BASE()
  const shadow = shadowsOf(n)

  if (n.type === 'TEXT') {
    stats.text++
    const b = toBox(n)
    return {
      ...base, id: b.id, type: 'text', name: n.name, text: b.text, role: 'body',
      family: b.family, fontSize: b.fontSize, fontWeight: b.fontWeight, lineHeight: b.lineHeight,
      tracking: n.style?.letterSpacing && n.style?.fontSize ? +(n.style.letterSpacing / n.style.fontSize).toFixed(4) : 0,
      measure: 0, width: Math.round(n.absoluteBoundingBox?.width || 0),
      align: TEXT_ALIGN[n.style?.textAlignHorizontal] || 'left', color: b.color || (b.gradient ? '' : 'inherit'), gradient: b.gradient, italic: /italic/i.test(n.style?.fontPostScriptName || ''), shadow,
    }
  }

  if (hasImageFill(n) || n.type === 'VECTOR' || !(n.children || []).length) {
    const b = toBox(n)
    if (b.kind === 'image') {
      stats.image++
      stats.wanted.set(b.id, { figmaId: n.id, format: n.type === 'VECTOR' || /icon|logo|vector/i.test(n.name) ? 'svg' : 'png' })
      return { ...base, id: b.id, type: 'image', name: n.name, src: '', alt: n.name,
        aspect: +(b.w / Math.max(b.h, 1)).toFixed(3), radius: b.radius, widthMode: 'fixed', width: Math.round(b.w), fit: 'cover', focal: '50% 50%', shadow }
    }
    stats.box++
    return { ...base, id: b.id, type: 'stack', name: n.name, direction: 'column', gap: 0,
      align: 'flex-start', justify: 'flex-start', widthMode: 'fixed', width: Math.round(b.w),
      background: b.background, gradient: b.gradient, radius: b.radius, padY: 0, padX: 0, shadow }
  }

  const kids = (n.children || []).filter((c) => c.visible !== false)

  // -- auto-layout: near one-to-one --
  if (n.layoutMode && n.layoutMode !== 'NONE') {
    stats.autoLayout++
    const row = n.layoutMode === 'HORIZONTAL'
    return {
      ...base, id: n.id.replace(/[:;]/g, '_'), type: row ? 'row' : 'stack', name: n.name,
      direction: row ? 'row' : 'column',
      gap: Math.round(n.itemSpacing || 0),
      align: ALIGN[n.counterAxisAlignItems] || 'flex-start',
      justify: ALIGN[n.primaryAxisAlignItems] || 'flex-start',
      widthMode: n.layoutGrow ? 'fill' : n.primaryAxisSizingMode === 'FIXED' ? 'fixed' : 'hug',
      width: Math.round(n.absoluteBoundingBox?.width || 0), ratio: '', wrap: n.layoutWrap === 'WRAP',
      background: solidFill(n), radius: Math.round(n.cornerRadius || 0),
      padY: Math.round(n.paddingTop || 0), padX: Math.round(n.paddingLeft || 0), shadow,
      children: kids.map((c) => convert(c, stats)),
    }
  }

  // -- no auto-layout: recover structure from the boxes --
  stats.geometry++
  const boxes = kids.map(toBox)
  const frame = n.absoluteBoundingBox
  const { tree, padding } = inferLayout(boxes, { x: frame.x, y: frame.y, w: frame.width, h: frame.height })

  // re-attach real content to the inferred skeleton, matched on id
  const byId = new Map()
  ;(function walk(node) { byId.set(node.id, node); (node.children || []).forEach(walk) })(tree)
  for (const c of kids) {
    const slot = byId.get(c.id.replace(/[:;]/g, '_'))
    if (!slot) continue
    const real = convert(c, stats)
    // Never let the converted node's own children replace the ones the
    // geometry pass placed inside this slot — that silently deletes content
    // whose only home in the tree was here.
    const realIds = new Set((real.children || []).map((x) => x.id))
    const adopted = (slot.children || []).filter((x) => !realIds.has(x.id))
    Object.assign(slot, real, {
      children: [...(real.children || []), ...adopted],
      pull: slot.pull, z: slot.z, spaceAfter: slot.spaceAfter,
    })
  }

  return {
    ...base, id: n.id.replace(/[:;]/g, '_'), type: 'stack', name: n.name, direction: 'column',
    gap: 0, align: 'flex-start', justify: 'flex-start', widthMode: 'fill',
    background: solidFill(n), radius: Math.round(n.cornerRadius || 0),
    padY: padding.top, padX: padding.left, shadow, children: [tree],
  }
}

// The nodes endpoint returns geometry and fills but never pixels. Rendered
// bytes come from /v1/images, which hands back short-lived URLs — so fetch them
// and inline, rather than shipping links that expire.
async function inlineImages({ fileKey, token, wanted, tree }) {
  const byFormat = { svg: [], png: [] }
  for (const [sanitized, meta] of wanted) byFormat[meta.format].push(meta.figmaId)

  const urls = {}
  for (const [format, ids] of Object.entries(byFormat)) {
    if (!ids.length) continue
    const q = `${API}/images/${fileKey}?ids=${encodeURIComponent(ids.join(','))}&format=${format}${format === 'png' ? '&scale=2' : ''}`
    const res = await fetch(q, { headers: { 'X-Figma-Token': token } })
    if (!res.ok) continue
    Object.assign(urls, (await res.json()).images || {})
  }

  const bySanitized = new Map()
  ;(function walk(n) { bySanitized.set(n.id, n); (n.children || []).forEach(walk) })(tree)

  let inlined = 0, failed = 0
  await Promise.all([...wanted].map(async ([sanitized, meta]) => {
    const node = bySanitized.get(sanitized)
    const src = urls[meta.figmaId]
    if (!node || !src) { failed++; return }
    try {
      const bytes = Buffer.from(await (await fetch(src)).arrayBuffer())
      node.src = `data:image/${meta.format === 'svg' ? 'svg+xml' : 'png'};base64,${bytes.toString('base64')}`
      inlined++
    } catch { failed++ }
  }))
  return { inlined, failed }
}

// Shared by both importers: a Figma-shaped node tree becomes a document.
// OpenPencil's `eval` emits the same shape, so structure recovery, gradients
// and craft extraction are identical whichever door the design came through.
export function convertFigmaDocument({ doc, fileName, source }) {
  const stats = { autoLayout: 0, geometry: 0, text: 0, image: 0, box: 0, wanted: new Map() }
  const frameW = Math.round(doc.absoluteBoundingBox?.width || 1440)
  const tree = convert(doc, stats)

  const seen = new Set()
  ;(function w(n) { seen.add(n.id); (n.children || []).forEach(w) })(tree)
  const dropped = []
  ;(function w(n) {
    if (n.visible !== false && !seen.has(n.id.replace(/[:;]/g, '_'))) dropped.push(`${n.type} ${n.name}`)
    ;(n.children || []).forEach(w)
  })(doc)
  stats.dropped = dropped

  const wanted = stats.wanted
  delete stats.wanted

  return {
    wanted, tree,
    doc: {
      version: 1,
      meta: { name: fileName || doc.name, viewports: { expanded: frameW, medium: 900, compact: 480 } },
      motion: [],
      source: { ...source, frameWidth: frameW },
      root: { ...BASE(), id: 'root', type: 'section', name: 'Page', padTop: 0, padBottom: 0, padX: 0,
        maxWidth: 0, background: solidFill(doc) || '#ffffff', children: [tree] },
    },
    stats,
  }
}

export async function importFromFigma({ url, token }) {
  const { fileKey, nodeId } = parseFigmaUrl(url)
  const res = await fetch(`${API}/files/${fileKey}/nodes?ids=${encodeURIComponent(nodeId)}&geometry=paths`,
    { headers: { 'X-Figma-Token': token } })
  if (!res.ok) throw new Error(`Figma REST ${res.status} ${res.statusText}${res.status === 403 ? ' — check FIGMA_TOKEN, or that the file is reachable by that account' : ''}`)
  const json = await res.json()
  const doc = json.nodes?.[nodeId]?.document
  if (!doc) throw new Error(`node ${nodeId} not found in ${fileKey}`)

  const stats = { autoLayout: 0, geometry: 0, text: 0, image: 0, box: 0, wanted: new Map() }
  const frameW = Math.round(doc.absoluteBoundingBox?.width || 1440)
  const tree = convert(doc, stats)

  // Every Figma node must appear in the output. Structure inference is allowed
  // to be a bad reading of the layout; it is never allowed to lose content.
  // Half of one file went missing here — whole groups, the display headline,
  // the price — and the import still reported success.
  const seen = new Set()
  ;(function w(n) { seen.add(n.id); (n.children || []).forEach(w) })(tree)
  const dropped = []
  ;(function w(n) {
    if (n.visible !== false && !seen.has(n.id.replace(/[:;]/g, '_'))) dropped.push(`${n.type} ${n.name}`)
    ;(n.children || []).forEach(w)
  })(doc)
  stats.dropped = dropped

  const img = stats.wanted.size
    ? await inlineImages({ fileKey, token, wanted: stats.wanted, tree })
    : { inlined: 0, failed: 0 }
  stats.inlined = img.inlined
  stats.failedImages = img.failed
  delete stats.wanted

  return {
    doc: {
      version: 1,
      // The base viewport IS the frame width. Compiling a 1728px design into a
      // 1440px canvas makes every absolute width overflow by construction —
      // the artwork spills, the background stops short, and none of it is the
      // designer's fault.
      meta: { name: json.name || doc.name, viewports: { expanded: frameW, medium: 900, compact: 480 } },
      motion: [],
      source: { tool: 'figma', fileKey, nodeId, frameWidth: frameW },
      root: { ...BASE(), id: 'root', type: 'section', name: 'Page', padTop: 0, padBottom: 0, padX: 0,
        maxWidth: 0, background: solidFill(doc) || '#ffffff', children: [tree] },
    },
    stats,
  }
}
