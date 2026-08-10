// ABSOLUTE GEOMETRY -> RELATIONS
//
// Most Figma files are not auto-layout. Someone draws boxes and they land at
// x/y with no structural meaning. Coordinates are exactly what the document
// model refuses to store, so an importer that passes them through produces a
// design that is exact at one width and broken at every other.
//
// This recovers structure the way a person reads a layout: find a clean line
// that separates the boxes into groups. If the line is horizontal the group is
// a vertical stack; if vertical, a row. Recurse. Boxes that cannot be separated
// are overlapping and become an explicit overlap group.
//
// Everything below the noise floor is treated as sloppiness and snapped away.
// Above it, a residual offset is a candidate optical nudge. Getting that wrong
// in either direction is costly: too low preserves every accidental
// misalignment as sacred, too high normalises away real craft.

export const NOISE = 2          // px — below this, differences are not intentional
const OPTICAL_MAX = 24          // px — above this it is layout, not a nudge

// Alignment is a judgement about intent, not a measurement, so it gets a looser
// tolerance than geometry. One decorative element sitting 2.5px off centre
// should not make an obviously centred hero read as left-aligned.
const ALIGN_EPS = 8

// Tight leading makes stacked text bounding boxes bleed into each other by a
// few px. That is not a designer stacking things on purpose. Only treat boxes
// as deliberately overlapping when the overlap is a real share of the smaller
// one; otherwise cut between them.
const OVERLAP_MIN_PX = 10
const OVERLAP_MIN_RATIO = 0.25

const right = (b) => b.x + b.w
const bottom = (b) => b.y + b.h
const contains = (a, b) =>
  a !== b && a.x - NOISE <= b.x && a.y - NOISE <= b.y &&
  right(a) + NOISE >= right(b) && bottom(a) + NOISE >= bottom(b) &&
  (a.w * a.h) > (b.w * b.h)

// ---- 0. containment: a box fully inside another is its child, not its sibling
export function nest(boxes) {
  const sorted = [...boxes].sort((a, b) => b.w * b.h - a.w * a.h)   // largest first

  // A box that would swallow most of its siblings is a backdrop, not a
  // container. Adopting them invents a hierarchy the design does not have,
  // and every one of them is lost the moment the backdrop's real children
  // replace the adopted set. One file lost half its nodes exactly this way.
  const backdrop = new Set()
  for (const p of sorted) {
    const swallowed = sorted.filter((b) => b !== p && contains(p, b)).length
    if (swallowed > Math.max(2, (sorted.length - 1) * 0.5)) { backdrop.add(p); p.isBackdrop = true }
  }

  const roots = []
  for (const box of sorted) {
    const parent = sorted.find((p) => !backdrop.has(p) && contains(p, box))
    if (parent) (parent.kids ||= []).push(box)
    else roots.push(box)
  }
  return roots
}

// ---- 1. split a set of boxes along one axis at every gap wide enough to be real
function partition(boxes, axis) {
  const start = axis === 'y' ? (b) => b.y : (b) => b.x
  const end = axis === 'y' ? bottom : right
  const sorted = [...boxes].sort((a, b) => start(a) - start(b))

  const size = (b) => end(b) - start(b)
  const groups = []
  let current = [sorted[0]]
  let reach = end(sorted[0])
  let reachBox = sorted[0]
  for (const box of sorted.slice(1)) {
    const overlap = reach - start(box)
    const minor = overlap < OVERLAP_MIN_PX || overlap < OVERLAP_MIN_RATIO * Math.min(size(box), size(reachBox))
    if (overlap <= NOISE || minor) {         // a clean line, or close enough to one
      groups.push({ boxes: current, end: Math.min(reach, start(box)) })
      current = [box]
      reach = end(box)
      reachBox = box
    } else {
      current.push(box)
      if (end(box) > reach) { reach = end(box); reachBox = box }
    }
  }
  groups.push({ boxes: current, end: reach })

  // gaps between consecutive groups
  const gaps = []
  for (let i = 1; i < groups.length; i++) gaps.push(Math.round(start(groups[i].boxes[0]) - groups[i - 1].end))
  return { groups: groups.map((g) => g.boxes), gaps }
}

// ---- 2. cross-axis alignment, read from where the children actually sit
function alignmentOf(groups, axis, box) {
  const lead = axis === 'y' ? (b) => b.x : (b) => b.y
  const size = axis === 'y' ? (b) => b.w : (b) => b.h
  const containerLead = axis === 'y' ? box.x : box.y
  const containerSize = axis === 'y' ? box.w : box.h

  const flat = groups.map((g) => ({ lead: Math.min(...g.map(lead)), size: Math.max(...g.map((b) => lead(b) + size(b))) - Math.min(...g.map(lead)) }))
  const same = (vals) => Math.max(...vals) - Math.min(...vals) <= ALIGN_EPS

  if (same(flat.map((f) => f.size)) && Math.abs(flat[0].size - containerSize) <= NOISE) return 'stretch'
  if (same(flat.map((f) => f.lead))) return 'flex-start'
  if (same(flat.map((f) => f.lead + f.size))) return 'flex-end'
  if (same(flat.map((f) => f.lead + f.size / 2 - containerLead - containerSize / 2))) return 'center'
  return 'flex-start'
}

// ---- 3. recursive build
let seq = 0
const uid = (p) => `${p}_${(++seq).toString(36)}`

export function build(boxes, container, depth = 0) {
  if (boxes.length === 1) return leaf(boxes[0], depth)

  // Try both axes and take the more CONFIDENT separation, not simply the first
  // that succeeds. A tall element spanning a column (hero art beside a copy
  // stack) makes a horizontal cut technically possible at a zero-width
  // boundary, which buries the real two-column structure. The wider gap is the
  // one a person actually reads as a division.
  const byY = partition(boxes, 'y')
  const byX = partition(boxes, 'x')
  const confidence = (p) => (p.groups.length < 2 ? -1 : Math.min(...p.gaps))

  let axis, groups, gaps
  if (confidence(byX) > confidence(byY)) ({ groups, gaps } = byX), (axis = 'x')
  else ({ groups, gaps } = byY), (axis = 'y')   // ties go to reading order

  if (groups.length === 1) {
    // nothing separates them: they overlap. Largest becomes the base, the rest
    // are expressed as deliberate overlap against it.
    const [base, ...rest] = [...boxes].sort((a, b) => b.w * b.h - a.w * a.h)
    const node = leaf(base, depth)
    node.children = [...(node.children || []), ...rest.map((b, i) => {
      const child = leaf(b, depth + 1)
      child.pull = { top: Math.round(bottom(base) - b.y), left: Math.round(base.x - b.x) }
      child.z = i + 1
      return child
    })]
    return node
  }

  const uniform = gaps.length === 0 || Math.max(...gaps) - Math.min(...gaps) <= NOISE
  const gap = gaps.length ? Math.min(...gaps) : 0
  const align = alignmentOf(groups, axis, container)

  const node = {
    id: uid(axis === 'y' ? 'stk' : 'row'),
    type: axis === 'y' ? 'stack' : 'row',
    name: axis === 'y' ? 'Stack' : 'Row',
    direction: axis === 'y' ? 'column' : 'row',
    gap: Math.max(0, gap), align, justify: 'flex-start', widthMode: 'fill',
    inferred: { from: 'absolute-geometry', axis, gaps },
    children: groups.map((g, i) => {
      const bounds = boundsOf(g)
      const child = g.length === 1 ? leaf(g[0], depth + 1) : build(g, bounds, depth + 1)
      // non-uniform spacing becomes explicit per-child rhythm rather than being
      // averaged away — that difference is usually deliberate
      if (!uniform && i < groups.length - 1) {
        const extra = gaps[i] - gap
        if (extra > NOISE) child.spaceAfter = Math.round(extra)
      }
      return child
    }),
  }
  return node
}

const boundsOf = (g) => ({
  x: Math.min(...g.map((b) => b.x)), y: Math.min(...g.map((b) => b.y)),
  w: Math.max(...g.map(right)) - Math.min(...g.map((b) => b.x)),
  h: Math.max(...g.map(bottom)) - Math.min(...g.map((b) => b.y)),
})

function leaf(box, depth) {
  const base = {
    id: box.id || uid('n'), name: box.name || 'Node',
    bleed: { left: 0, right: 0 }, nudge: { x: 0, y: 0 }, pull: { top: 0, left: 0 },
    spaceAfter: 0, selfX: 'start', z: 0, shadow: [], responsive: [], children: [],
  }
  base.responsive = {}

  if (box.kind === 'text')
    return { ...base, type: 'text', text: box.text || '', role: box.role || 'body',
      family: box.family || 'Inter', fontSize: box.fontSize || 16, fontWeight: box.fontWeight || 400,
      lineHeight: box.lineHeight || 1.4, tracking: 0, measure: 0, align: 'left', color: box.color || '#000000', italic: false }

  if (box.kind === 'image') {
    const img = { ...base, type: 'image', src: box.src || '', alt: box.name || '',
      aspect: +(box.w / box.h).toFixed(3), radius: box.radius || 0, widthMode: 'fixed', width: Math.round(box.w), fit: 'cover', focal: '50% 50%' }
    // An image can contain other elements — decorative shapes layered over a
    // backdrop, a badge on a photo. Dropping them because <img> takes no
    // children is silent data loss, so wrap instead.
    const over = box.kids?.length ? nest(box.kids) : []
    if (!over.length) return img
    const layered = over.length === 1 ? leaf(over[0], depth + 1) : build(over, box, depth + 1)
    layered.pull = { top: Math.round(box.h), left: Math.round(over[0].x - box.x) }
    layered.z = 1
    return { ...base, id: `${img.id}_wrap`, type: 'stack', name: `${box.name || 'Image'} group`,
      direction: 'column', gap: 0, align: 'flex-start', justify: 'flex-start',
      widthMode: 'fixed', width: Math.round(box.w), background: '', radius: 0, padY: 0, padX: 0,
      children: [img, layered] }
  }

  // a plain rectangle with children becomes a container; without, a fixed box
  const kids = box.kids?.length ? nest(box.kids) : []
  const node = {
    ...base, type: 'stack', direction: 'column', gap: 0, align: 'flex-start', justify: 'flex-start',
    widthMode: 'fixed', width: Math.round(box.w), background: box.background || '',
    radius: box.radius || 0, padY: 0, padX: 0,
  }
  if (kids.length) {
    const inner = boundsOf(kids)
    node.padX = Math.round(inner.x - box.x)
    node.padY = Math.round(inner.y - box.y)
    const built = kids.length === 1 ? leaf(kids[0], depth + 1) : build(kids, box, depth + 1)
    node.children = [built]
  } else {
    node.minHeight = Math.round(box.h)
  }
  return node
}

// ---- entry point
export function inferLayout(boxes, frame) {
  seq = 0
  const roots = nest(boxes.map((b) => ({ ...b })))
  const tree = roots.length === 1 ? leaf(roots[0], 0) : build(roots, frame, 0)
  const inner = boundsOf(roots)
  return {
    tree,
    padding: { top: Math.round(inner.y - frame.y), left: Math.round(inner.x - frame.x) },
    stats: { inputBoxes: boxes.length, rootBoxes: roots.length, nested: boxes.length - roots.length },
  }
}
