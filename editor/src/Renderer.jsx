// SHARED RENDERER. Used by (a) the editor canvas and (b) the headless reference
// render the compiler ships in the package. Same code both places, so the
// reference screenshots are by construction what the designer saw.
import { resolve } from './model.js'

export function styleFor(n, vp) {
  const s = {}
  const px = (v) => (typeof v === 'number' ? `${v}px` : v)

  if (n.type === 'section') {
    s.paddingTop = px(n.padTop || 0)
    s.paddingBottom = px(n.padBottom || 0)
    if (n.background) s.background = n.background
    s.width = '100%'
  }

  if (n.type === 'stack' || n.type === 'row') {
    s.display = 'flex'
    s.flexDirection = n.direction || (n.type === 'row' ? 'row' : 'column')
    s.gap = px(n.gap ?? 0)
    s.alignItems = n.align || 'stretch'
    s.justifyContent = n.justify || 'flex-start'
    if (n.wrap) s.flexWrap = 'wrap'
    if (n.type === 'row' && n.ratio) {
      s.display = 'grid'
      s.gridTemplateColumns = n.ratio.split(/\s+/).map((x) => `${x}fr`).join(' ')
    }
    if (n.background) s.background = n.background
    if (n.gradient) s.backgroundImage = n.gradient
    if (n.radius) s.borderRadius = px(n.radius)
    if (n.padY) { s.paddingTop = px(n.padY); s.paddingBottom = px(n.padY) }
    if (n.padX) { s.paddingLeft = px(n.padX); s.paddingRight = px(n.padX) }
  }

  if (n.type === 'text') {
    s.fontFamily = `"${n.family}", system-ui, sans-serif`
    s.fontSize = px(n.fontSize)
    s.fontWeight = n.fontWeight
    s.lineHeight = n.lineHeight
    s.letterSpacing = n.tracking ? `${n.tracking}em` : 'normal'
    s.textAlign = n.align
    s.color = n.color
    s.margin = 0
    if (n.italic) s.fontStyle = 'italic'
    // gradient text: paint the gradient and clip it to the glyphs
    if (n.gradient) {
      s.backgroundImage = n.gradient
      s.WebkitBackgroundClip = 'text'
      s.backgroundClip = 'text'
      s.color = 'transparent'
    }
    if (n.measure) s.maxWidth = `${n.measure}ch`
    // Figma gives text frames a px width; `ch` alone cannot express it, and
    // without this the line-breaks are wrong on every imported heading.
    if (n.width) s.width = px(n.width)
    if (n.role === 'eyebrow') s.textTransform = 'uppercase'
  }

  if (n.type === 'image') {
    s.display = 'block'
    s.borderRadius = px(n.radius)
    s.objectFit = n.fit
    s.objectPosition = n.focal
    s.aspectRatio = String(n.aspect)
    s.width = n.widthMode === 'fill' ? '100%' : px(n.width)
    // no placeholder fill here — it shows through transparent SVGs
  }

  if (n.type === 'button') {
    s.display = 'inline-flex'
    s.alignItems = 'center'
    s.justifyContent = 'center'
    s.padding = `${n.padY}px ${n.padX}px`
    s.borderRadius = px(n.radius)
    s.background = n.background
    s.color = n.color
    s.fontFamily = `"${n.family}", system-ui, sans-serif`
    s.fontSize = px(n.fontSize)
    s.fontWeight = n.fontWeight
    s.letterSpacing = n.tracking ? `${n.tracking}em` : 'normal'
    s.textDecoration = 'none'
    // hug via width, not alignSelf — hardcoding flex-start here overrode the
    // parent's `align`, so a centred stack could never centre its button
    s.width = 'fit-content'
    s.whiteSpace = 'nowrap'
  }

  // ---- craft properties ----
  if (n.shadow?.length) {
    s.boxShadow = n.shadow.map((l) => `${l.x}px ${l.y}px ${l.blur}px ${l.spread || 0}px ${l.color}`).join(', ')
  }
  const bl = n.bleed?.left || 0, br = n.bleed?.right || 0
  if (bl) s.marginLeft = px(-bl)
  if (br) s.marginRight = px(-br)
  const pt = n.pull?.top || 0, pl = n.pull?.left || 0
  if (pt) s.marginTop = px(-pt)
  if (pl) s.marginLeft = px(-(pl + bl))
  const nx = n.nudge?.x || 0, ny = n.nudge?.y || 0
  if (nx || ny) {
    s.position = 'relative'
    s.left = px(nx)
    s.top = px(ny)
  }
  if (n.z) { s.position = s.position || 'relative'; s.zIndex = n.z }
  if (n.spaceAfter) s.marginBottom = px(n.spaceAfter)
  // 'start' means "no opinion" — emitting it makes block-level boxes shrink to
  // fit in Chromium, which silently narrowed any container whose content was
  // narrower than the column. The compiler already treats it as the default.
  if (n.selfX && n.selfX !== 'start') s.justifySelf = n.selfX
  if (n.widthMode === 'hug') s.width = 'fit-content'
  if (n.widthMode === 'fixed' && n.width) { s.width = px(n.width); s.flexShrink = 0 }
  return s
}

export function Node({ node, vp, selectedId, onSelect }) {
  const n = resolve(node, vp)
  const style = styleFor(n, vp)
  const sel = selectedId === n.id
  const interactive = !!onSelect
  const ring = sel && interactive ? { outline: '2px solid #2f4dd0', outlineOffset: '1px' } : {}
  const click = interactive
    ? (e) => { e.stopPropagation(); onSelect(n.id) }
    : undefined

  const kids = (n.children || []).map((c) => (
    <Node key={c.id} node={c} vp={vp} selectedId={selectedId} onSelect={onSelect} />
  ))

  // data-node-id lets the compiler measure its own render and emit resolved
  // geometry. Without it the package ships intent only, and consumers have to
  // reverse-engineer the box model from the reference screenshots.
  const id = { 'data-node-id': n.id }

  if (n.type === 'text') {
    const Tag = n.role === 'display' ? 'h1' : n.role === 'h2' ? 'h2' : n.role === 'h3' ? 'h3' : 'p'
    // Mixed inline formatting. Figma text nodes carry style runs, and landing
    // page copy is full of them (bold phrases, inline links). A single string
    // per node cannot represent that.
    const body = n.runs?.length
      ? n.runs.map((r, i) => {
          const rs = {
            fontWeight: r.fontWeight ?? n.fontWeight,
            color: r.color ?? n.color,
            fontStyle: r.italic ? 'italic' : undefined,
            textDecoration: r.href ? 'underline' : undefined,
          }
          return r.href
            ? <a key={i} href={r.href} style={{ ...rs, textUnderlinePosition: 'from-font' }}>{r.text}</a>
            : <span key={i} style={rs}>{r.text}</span>
        })
      : n.text
    return <Tag {...id} style={{ ...style, ...ring }} onClick={click}>{body}</Tag>
  }
  if (n.type === 'image') {
    return n.src
      ? <img {...id} src={n.src} alt={n.alt} style={{ ...style, ...ring }} onClick={click} />
      : <div {...id} style={{ ...style, ...ring, display: 'grid', placeItems: 'center', color: '#a89f92', fontSize: 13, fontFamily: 'system-ui' }} onClick={click}>no image</div>
  }
  if (n.type === 'button') {
    return <a {...id} href={n.href} style={{ ...style, ...ring }} onClick={(e) => { e.preventDefault(); click?.(e) }}>{n.text}</a>
  }
  if (n.type === 'section') {
    const inner = n.maxWidth
      ? <div data-node-id={`${n.id}__inner`} style={{ maxWidth: `${n.maxWidth}px`, margin: '0 auto', paddingLeft: n.padX, paddingRight: n.padX, position: 'relative' }}>{kids}</div>
      : kids
    return <section {...id} style={{ ...style, ...ring }} onClick={click}>{inner}</section>
  }
  return <div {...id} style={{ ...style, ...ring }} onClick={click}>{kids}</div>
}

export function Renderer({ doc, vp, selectedId, onSelect }) {
  // Page background comes from the document, not a constant. Hardcoding a
  // light value painted cream everywhere a dark design's content did not
  // reach, which reads as the background failing to cover the page.
  const page = doc.root?.background || '#ffffff'
  return (
    <div style={{ width: '100%', minHeight: '100%', overflowX: 'clip', background: page }}>
      <Node node={doc.root} vp={vp} selectedId={selectedId} onSelect={onSelect} />
    </div>
  )
}
