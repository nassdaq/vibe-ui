// OPENPENCIL -> DOCUMENT MODEL
//
// OpenPencil reads .pen and .fig locally and exposes the Figma plugin API
// through `openpencil eval`. That removes three problems at once: no personal
// access token, no REST rate limit, and no seat gate — the file on disk is the
// source. It also reads OpenPencil's own documents, whose layout is Yoga-backed
// flex and grid, so anything authored or corrected there arrives relational and
// never touches the geometry inference at all.
//
//   node bin/vibeui.mjs import design.pen --design out.json
//
// Requires the CLI once:  npm i -g @open-pencil/cli

import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'

// Runs inside `openpencil eval`. Emits nodes in the shape the Figma REST
// importer already understands, so the mapping, geometry inference, gradient
// and image handling are all reused unchanged.
const DUMP = `
const paint = (p) => {
  if (!p) return []
  return p.filter((f) => f.visible !== false).map((f) => ({
    type: f.type, visible: f.visible, opacity: f.opacity, blendMode: f.blendMode,
    color: f.color, gradientStops: f.gradientStops, gradientHandlePositions: f.gradientHandlePositions,
  }))
}
const lenPx = (v, fontSize) => {
  if (!v || typeof v !== 'object') return undefined
  if (v.unit === 'PIXELS') return v.value
  if (v.unit === 'PERCENT') return (v.value / 100) * (fontSize || 0)
  return undefined
}
const one = (v) => (v === figma.mixed ? undefined : v)

function box(n) {
  const b = n.absoluteBoundingBox
  if (b) return { x: b.x, y: b.y, width: b.width, height: b.height }
  return { x: n.x ?? 0, y: n.y ?? 0, width: n.width ?? 0, height: n.height ?? 0 }
}

function walk(n) {
  const fontSize = one(n.fontSize)
  const fontName = one(n.fontName)
  const out = {
    id: n.id, name: n.name, type: n.type, visible: n.visible !== false,
    absoluteBoundingBox: box(n),
    fills: paint(one(n.fills)),
    effects: (n.effects || []).filter((e) => e.visible !== false),
    cornerRadius: one(n.cornerRadius),
  }
  if (n.type === 'TEXT') {
    out.characters = n.characters
    out.style = {
      fontSize, fontFamily: fontName && fontName.family,
      fontPostScriptName: fontName && fontName.style,
      fontWeight: one(n.fontWeight),
      lineHeightPx: lenPx(one(n.lineHeight), fontSize),
      letterSpacing: lenPx(one(n.letterSpacing), fontSize),
      textAlignHorizontal: n.textAlignHorizontal,
    }
  }
  if (n.layoutMode && n.layoutMode !== 'NONE') {
    out.layoutMode = n.layoutMode
    out.itemSpacing = n.itemSpacing
    out.counterAxisSpacing = n.counterAxisSpacing
    out.primaryAxisAlignItems = n.primaryAxisAlignItems
    out.counterAxisAlignItems = n.counterAxisAlignItems
    out.primaryAxisSizingMode = n.primaryAxisSizingMode
    out.counterAxisSizingMode = n.counterAxisSizingMode
    out.layoutWrap = n.layoutWrap
    out.paddingTop = n.paddingTop; out.paddingRight = n.paddingRight
    out.paddingBottom = n.paddingBottom; out.paddingLeft = n.paddingLeft
  }
  if (n.layoutGrow != null) out.layoutGrow = n.layoutGrow
  if (n.layoutAlign) out.layoutAlign = n.layoutAlign
  if (n.children) out.children = n.children.map(walk)
  return out
}

const page = figma.currentPage
const roots = page.children
const target = __TARGET__
const node = target ? (roots.find((c) => c.id === target) || page.findOne((c) => c.id === target)) : roots[0]
JSON.stringify({ name: figma.root.name, document: walk(node) })
`

export function isOpenPencilFile(p) {
  return /\.(pen|fig)$/i.test(p) && existsSync(p)
}

export async function importFromOpenPencil({ file, nodeId, bin = 'openpencil' }) {
  const code = DUMP.replace('__TARGET__', nodeId ? JSON.stringify(nodeId) : 'null')
  let raw
  try {
    raw = execFileSync(bin, [ 'eval', file, '--stdin', '--json', '--quiet' ],
      { input: code, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 })
  } catch (e) {
    const hint = /ENOENT/.test(e.message)
      ? `\n  ${bin} not found — install it with:  npm i -g @open-pencil/cli`
      : `\n  ${String(e.stderr || e.message).trim().split('\n').slice(0, 4).join('\n  ')}`
    throw new Error(`openpencil eval failed on ${file}${hint}`)
  }

  // the CLI wraps eval output; find the JSON payload wherever it lands
  let payload
  try {
    const parsed = JSON.parse(raw)
    payload = typeof parsed === 'string' ? JSON.parse(parsed)
      : parsed.result ? (typeof parsed.result === 'string' ? JSON.parse(parsed.result) : parsed.result)
      : parsed
  } catch {
    const m = raw.match(/\{[\s\S]*\}/)
    if (!m) throw new Error(`could not parse openpencil output:\n${raw.slice(0, 400)}`)
    payload = JSON.parse(m[0])
  }
  if (!payload?.document) throw new Error('openpencil returned no document node')

  // Hand off to the Figma converter — same node shape, so geometry inference,
  // gradients and structure recovery are all shared.
  const { convertFigmaDocument } = await import('./figma-rest.mjs')
  return convertFigmaDocument({ doc: payload.document, fileName: payload.name, source: { tool: 'openpencil', file, nodeId: nodeId || null } })
}
