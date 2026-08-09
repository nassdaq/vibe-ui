// Runs the geometry pass against real absolute-positioned Figma nodes.
// Case 1 is the user's Drafts file, read via the Figma MCP:
//   MU5dPBCqY09uAZPQGPwgzR node 1:2 — two rectangles, a label inside one.
// Case 2 is a synthetic hero with uneven rhythm, nested groups and an
// overlapping badge, to exercise the parts case 1 does not reach.

import { inferLayout } from './geometry.mjs'

const CASES = {
  'drafts-frame-1:2': {
    frame: { x: 0, y: 0, w: 571, h: 555 },
    boxes: [
      { id: 'rect1', name: 'Rectangle 1', x: 72, y: 69, w: 167, h: 136, kind: 'rect', background: '#d9d9d9', radius: 8 },
      { id: 'rect2', name: 'Rectangle 2', x: 316, y: 68, w: 175, h: 137, kind: 'rect', background: '#d9d9d9', radius: 8 },
      { id: 'label', name: 'TEST', x: 151, y: 142, w: 31, h: 15, kind: 'text', text: 'TEST', fontSize: 12, color: '#000000' },
    ],
  },
  'synthetic-hero': {
    frame: { x: 0, y: 0, w: 1200, h: 700 },
    boxes: [
      { id: 'eyebrow', name: 'Eyebrow', x: 80, y: 80, w: 180, h: 16, kind: 'text', text: 'INVOICING', fontSize: 13, color: '#2f4dd0' },
      { id: 'headline', name: 'Headline', x: 80, y: 116, w: 520, h: 120, kind: 'text', text: 'Get paid on time', fontSize: 56, fontWeight: 700 },
      { id: 'sub', name: 'Sub', x: 80, y: 268, w: 460, h: 52, kind: 'text', text: 'Reminders that send themselves.', fontSize: 20, color: '#56525f' },
      { id: 'cta', name: 'CTA', x: 80, y: 356, w: 168, h: 48, kind: 'rect', background: '#16151a', radius: 4 },
      { id: 'ctaLabel', name: 'Start free', x: 108, y: 372, w: 112, h: 16, kind: 'text', text: 'Start free', fontSize: 15, color: '#ffffff' },
      { id: 'art', name: 'Art', x: 700, y: 96, w: 420, h: 300, kind: 'image', radius: 6 },
      { id: 'badge', name: 'Badge', x: 640, y: 330, w: 200, h: 88, kind: 'rect', background: '#ffffff', radius: 4 },
    ],
  },
}

const show = (n, d = 0) => {
  const pad = '  '.repeat(d)
  const bits = []
  if (n.gap != null && n.type !== 'text') bits.push(`gap=${n.gap}`)
  if (n.align) bits.push(`align=${n.align}`)
  if (n.spaceAfter) bits.push(`spaceAfter=${n.spaceAfter}`)
  if (n.pull?.top || n.pull?.left) bits.push(`pull=${n.pull.top}/${n.pull.left}`)
  if (n.z) bits.push(`z=${n.z}`)
  if (n.padX || n.padY) bits.push(`pad=${n.padY}/${n.padX}`)
  if (n.type === 'text') bits.push(`"${n.text}"`)
  console.log(`${pad}${n.type.padEnd(6)} ${(n.name || n.id).padEnd(12)} ${bits.join(' ')}`)
  ;(n.children || []).forEach((c) => show(c, d + 1))
}

for (const [name, c] of Object.entries(CASES)) {
  console.log(`\n=== ${name} ===`)
  const { tree, padding, stats } = inferLayout(c.boxes, c.frame)
  console.log(`  ${stats.inputBoxes} boxes -> ${stats.rootBoxes} roots, ${stats.nested} nested by containment`)
  console.log(`  frame padding ${padding.top}/${padding.left}\n`)
  show(tree, 1)
}
console.log()
