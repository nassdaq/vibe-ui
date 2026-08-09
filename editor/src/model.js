// Document model. Everything a designer expresses is stored as a RELATION
// (flex/grid + gap + sizing mode), never as an x/y coordinate. That is what
// makes exact reproduction and responsive reproduction the same problem.

export const VIEWPORTS = { expanded: 1440, medium: 900, compact: 480 }
export const VP_ORDER = ['expanded', 'medium', 'compact']

let seq = 0
export const uid = (t) => `${t}_${(++seq).toString(36)}${Math.floor(performance.now() % 1e5).toString(36)}`

export const TYPE_ROLES = ['display', 'h2', 'h3', 'lead', 'body', 'eyebrow', 'caption']

const baseNode = (type, name) => ({
  id: uid(type),
  type,
  name,
  // ---- craft properties: the 14 fields the bench identified ----
  bleed: { left: 0, right: 0 },   // px escaping the container edge
  nudge: { x: 0, y: 0 },          // optical offset, intentional, must not be normalized
  pull: { top: 0, left: 0 },      // overlap: negative margin, creates z-layering
  spaceAfter: 0,                  // intra-stack rhythm — a uniform gap cannot express this
  z: 0,
  shadow: [],                     // ordered layer list
  responsive: {},                 // { medium: {...partial}, compact: {...partial} }
  children: [],
})

export function makeNode(type) {
  const n = baseNode(type, type)
  switch (type) {
    case 'section':
      return { ...n, name: 'Section', padTop: 88, padBottom: 96, padX: 32, maxWidth: 1120, background: '' }
    case 'stack':
      return { ...n, name: 'Stack', direction: 'column', gap: 24, align: 'stretch', justify: 'flex-start', widthMode: 'fill', background: '', radius: 0, padY: 0, padX: 0 }
    case 'row':
      return { ...n, name: 'Row', direction: 'row', gap: 32, align: 'flex-start', justify: 'flex-start', widthMode: 'fill', wrap: false, ratio: '', background: '', radius: 0, padY: 0, padX: 0 }
    case 'text':
      return {
        ...n, name: 'Text', text: 'Text', role: 'body',
        family: 'Helvetica Neue', fontSize: 17, fontWeight: 400, lineHeight: 1.65,
        tracking: 0, measure: 60, align: 'left', color: '#16151a', italic: false,
      }
    case 'image':
      return { ...n, name: 'Image', src: '', alt: '', aspect: 1.4, radius: 6, widthMode: 'fill', width: 420, fit: 'cover', focal: '50% 50%' }
    case 'button':
      return {
        ...n, name: 'Button', text: 'Start free', href: '#',
        family: 'Helvetica Neue', fontSize: 16, fontWeight: 500, tracking: 0,
        padY: 15, padX: 26, radius: 3, background: '#16151a', color: '#faf8f5',
      }
    default:
      return n
  }
}

export const CHILD_TYPES = ['section', 'stack', 'row', 'text', 'image', 'button']
export const CAN_HAVE_CHILDREN = new Set(['section', 'stack', 'row'])

// Merge base props with the active viewport override.
// Overrides CASCADE, narrowest-last: compact inherits medium inherits base.
// Without this every override has to be restated at every breakpoint.
export function resolve(node, vp) {
  if (vp === 'expanded') return node
  const chain = vp === 'medium' ? ['medium'] : ['medium', 'compact']
  let out = node
  for (const k of chain) {
    const ov = node.responsive?.[k]
    if (!ov) continue
    out = {
      ...out, ...ov,
      bleed: { ...out.bleed, ...(ov.bleed || {}) },
      nudge: { ...out.nudge, ...(ov.nudge || {}) },
      pull: { ...out.pull, ...(ov.pull || {}) },
      shadow: ov.shadow ?? out.shadow,
    }
  }
  return out
}

// ---- tree ops (immutable) ----
export function findNode(root, id) {
  if (root.id === id) return root
  for (const c of root.children || []) {
    const f = findNode(c, id)
    if (f) return f
  }
  return null
}

export function findParent(root, id) {
  for (const c of root.children || []) {
    if (c.id === id) return root
    const f = findParent(c, id)
    if (f) return f
  }
  return null
}

// Deep clone with fresh ids — otherwise duplicates collide in the package.
export function cloneNode(node) {
  return {
    ...structuredClone(node),
    id: uid(node.type),
    children: (node.children || []).map(cloneNode),
  }
}

export function insertAfter(root, siblingId, node) {
  return mapTree(root, (n) => {
    const i = (n.children || []).findIndex((c) => c.id === siblingId)
    if (i < 0) return n
    const kids = [...n.children]
    kids.splice(i + 1, 0, node)
    return { ...n, children: kids }
  })
}

export function ancestorsOf(root, id) {
  const path = []
  let cur = id
  while (cur && cur !== root.id) {
    const p = findParent(root, cur)
    if (!p) break
    path.unshift(p)
    cur = p.id
  }
  return path
}

export function mapTree(root, fn) {
  const next = fn(root)
  if (!next.children?.length) return next
  return { ...next, children: next.children.map((c) => mapTree(c, fn)) }
}

export function updateNode(root, id, patch) {
  return mapTree(root, (n) => (n.id === id ? { ...n, ...patch } : n))
}

export function addChild(root, parentId, node) {
  return mapTree(root, (n) =>
    n.id === parentId ? { ...n, children: [...(n.children || []), node] } : n
  )
}

export function removeNode(root, id) {
  return mapTree(root, (n) => ({
    ...n,
    children: (n.children || []).filter((c) => c.id !== id),
  }))
}

export function moveSibling(root, id, dir) {
  return mapTree(root, (n) => {
    const i = (n.children || []).findIndex((c) => c.id === id)
    if (i < 0) return n
    const j = i + dir
    if (j < 0 || j >= n.children.length) return n
    const kids = [...n.children]
    ;[kids[i], kids[j]] = [kids[j], kids[i]]
    return { ...n, children: kids }
  })
}

export function newDoc() {
  const root = { ...makeNode('section'), name: 'Page', id: 'root', padTop: 0, padBottom: 0, padX: 0, maxWidth: 0 }
  return {
    version: 1,
    meta: { name: 'Untitled', viewports: VIEWPORTS },
    motion: [], // explicit. empty = "no motion, on purpose"
    root,
  }
}
