import { useState, useEffect, useMemo, useCallback, useRef } from 'react'
import {
  VIEWPORTS, VP_ORDER, CHILD_TYPES, CAN_HAVE_CHILDREN, TYPE_ROLES,
  makeNode, newDoc, findNode, findParent, ancestorsOf, cloneNode, insertAfter,
  updateNode, addChild, removeNode, moveSibling, resolve,
} from './model.js'
import { Renderer } from './Renderer.jsx'

const KEY = 'uicompiler.doc.v1'
const load = () => { try { return JSON.parse(localStorage.getItem(KEY)) || null } catch { return null } }

const P = { font: '12px ui-monospace, SFMono-Regular, Menlo, monospace' }
const panel = { background: '#fff', borderRight: '1px solid #e4e0da', overflowY: 'auto', padding: 12 }
const btn = { ...P, padding: '4px 8px', border: '1px solid #ddd8d0', borderRadius: 3, background: '#fff', cursor: 'pointer' }

function Field({ label, children, dim }) {
  return (
    <label style={{ display: 'grid', gridTemplateColumns: '84px 1fr', alignItems: 'center', gap: 8, marginBottom: 6, ...P, color: dim ? '#9b948a' : '#3c3a44' }}>
      <span style={{ textAlign: 'right' }}>{label}</span>
      {children}
    </label>
  )
}
const inp = { ...P, width: '100%', padding: '4px 6px', border: '1px solid #ddd8d0', borderRadius: 3, background: '#fff' }
const Num = ({ v, on, step = 1 }) => <input type="number" step={step} value={v ?? 0} onChange={(e) => on(parseFloat(e.target.value) || 0)} style={inp} />
const Txt = ({ v, on }) => <input value={v ?? ''} onChange={(e) => on(e.target.value)} style={inp} />
const Sel = ({ v, on, opts }) => <select value={v} onChange={(e) => on(e.target.value)} style={inp}>{opts.map((o) => <option key={o} value={o}>{o}</option>)}</select>

function Tree({ node, depth, selectedId, onSelect }) {
  const sel = node.id === selectedId
  return (
    <div>
      <div onClick={() => onSelect(node.id)}
        style={{ ...P, padding: '3px 6px', paddingLeft: 6 + depth * 12, cursor: 'pointer', borderRadius: 3,
          background: sel ? '#2f4dd0' : 'transparent', color: sel ? '#fff' : '#3c3a44' }}>
        {node.type === 'text' ? `“${(node.text || '').slice(0, 16)}”` : node.name}
        <span style={{ opacity: 0.55, marginLeft: 6 }}>{node.type}</span>
      </div>
      {(node.children || []).map((c) => <Tree key={c.id} node={c} depth={depth + 1} selectedId={selectedId} onSelect={onSelect} />)}
    </div>
  )
}

export default function App() {
  const [doc, setDoc] = useState(() => load() || newDoc())
  const [vp, setVp] = useState('expanded')
  const [selectedId, setSelectedId] = useState('root')
  const [zoom, setZoom] = useState('fit')
  const [ww, setWw] = useState(() => window.innerWidth)
  const hist = useRef({ past: [], future: [] })
  const [, bump] = useState(0)

  useEffect(() => {
    const h = () => setWw(window.innerWidth)
    window.addEventListener('resize', h)
    return () => window.removeEventListener('resize', h)
  }, [])

  // First run with no saved doc: pick up whatever the compiler last wrote.
  useEffect(() => {
    if (load()) return
    fetch('/design.json').then((r) => (r.ok ? r.json() : null)).then((d) => { if (d?.root) setDoc(d) }).catch(() => {})
  }, [])

  useEffect(() => { localStorage.setItem(KEY, JSON.stringify(doc)) }, [doc])

  // ---- history ----
  const apply = useCallback((fn) => {
    setDoc((d) => {
      hist.current.past.push(d)
      if (hist.current.past.length > 80) hist.current.past.shift()
      hist.current.future = []
      return fn(d)
    })
    bump((n) => n + 1)
  }, [])
  const undo = useCallback(() => {
    setDoc((d) => {
      const prev = hist.current.past.pop()
      if (!prev) return d
      hist.current.future.unshift(d)
      return prev
    })
    bump((n) => n + 1)
  }, [])
  const redo = useCallback(() => {
    setDoc((d) => {
      const next = hist.current.future.shift()
      if (!next) return d
      hist.current.past.push(d)
      return next
    })
    bump((n) => n + 1)
  }, [])

  const selected = useMemo(() => findNode(doc.root, selectedId) || doc.root, [doc, selectedId])
  const crumbs = useMemo(() => ancestorsOf(doc.root, selected.id), [doc, selected.id])
  const view = resolve(selected, vp)
  const overriding = vp !== 'expanded'
  const zoomScale = zoom === 'fit' ? Math.min(1, (ww - 196 - 248 - 56) / VIEWPORTS[vp]) : parseFloat(zoom)

  const set = (patch) => apply((d) => ({
    ...d,
    root: updateNode(d.root, selected.id,
      overriding
        ? { responsive: { ...selected.responsive, [vp]: { ...(selected.responsive?.[vp] || {}), ...patch } } }
        : patch),
  }))
  const setDeep = (key, patch) => set({ [key]: { ...(view[key] || {}), ...patch } })

  // Insert inside the selection when it can hold children, otherwise as its sibling.
  const add = (type) => {
    const n = makeNode(type)
    if (CAN_HAVE_CHILDREN.has(selected.type)) apply((d) => ({ ...d, root: addChild(d.root, selected.id, n) }))
    else if (selected.id === 'root') apply((d) => ({ ...d, root: addChild(d.root, 'root', n) }))
    else apply((d) => ({ ...d, root: insertAfter(d.root, selected.id, n) }))
    setSelectedId(n.id)
  }
  const duplicate = () => {
    if (selected.id === 'root') return
    const c = cloneNode(selected)
    apply((d) => ({ ...d, root: insertAfter(d.root, selected.id, c) }))
    setSelectedId(c.id)
  }
  const del = () => {
    if (selected.id === 'root') return
    const p = findParent(doc.root, selected.id)
    apply((d) => ({ ...d, root: removeNode(d.root, selected.id) }))
    setSelectedId(p?.id || 'root')
  }
  const selectParent = () => { const p = findParent(doc.root, selected.id); if (p) setSelectedId(p.id) }

  // ---- keyboard ----
  useEffect(() => {
    const h = (e) => {
      const typing = /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)
      const mod = e.metaKey || e.ctrlKey
      if (mod && e.key.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); return }
      if (typing) return
      if (mod && e.key.toLowerCase() === 'd') { e.preventDefault(); duplicate(); return }
      if (e.key === 'Escape') { e.preventDefault(); selectParent(); return }
      if (e.key === 'Backspace' || e.key === 'Delete') { e.preventDefault(); del() }
    }
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  })

  const exportDoc = () => {
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([JSON.stringify(doc, null, 2)], { type: 'application/json' }))
    a.download = 'design.json'; a.click()
  }
  const importDoc = (file) => {
    const r = new FileReader()
    r.onload = () => { try { const d = JSON.parse(r.result); if (d?.root) { apply(() => d); setSelectedId('root') } } catch { alert('not a valid design.json') } }
    r.readAsText(file)
  }
  const upload = (file) => { const r = new FileReader(); r.onload = () => set({ src: r.result }); r.readAsDataURL(file) }

  return (
    <div style={{ display: 'grid', gridTemplateColumns: '196px 1fr 248px', height: '100vh', background: '#f3f0eb' }}>
      {/* ---- left ---- */}
      <div style={panel}>
        <div style={{ ...P, fontWeight: 700, marginBottom: 8 }}>LAYERS</div>
        <Tree node={doc.root} depth={0} selectedId={selectedId} onSelect={setSelectedId} />

        <div style={{ ...P, fontWeight: 700, margin: '14px 0 6px' }}>
          ADD {CAN_HAVE_CHILDREN.has(selected.type) ? 'INSIDE' : 'AFTER'}
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
          {CHILD_TYPES.map((t) => <button key={t} onClick={() => add(t)} style={btn}>+{t}</button>)}
        </div>

        <div style={{ display: 'flex', gap: 4, marginTop: 10 }}>
          <button onClick={() => apply((d) => ({ ...d, root: moveSibling(d.root, selectedId, -1) }))} style={{ ...btn, flex: 1 }} title="move up">↑</button>
          <button onClick={() => apply((d) => ({ ...d, root: moveSibling(d.root, selectedId, 1) }))} style={{ ...btn, flex: 1 }} title="move down">↓</button>
          <button onClick={duplicate} style={{ ...btn, flex: 1 }} title="duplicate (⌘D)">⧉</button>
          <button onClick={del} style={{ ...btn, flex: 1, color: '#b4232a' }} title="delete (⌫)">del</button>
        </div>

        <div style={{ ...P, fontWeight: 700, margin: '16px 0 6px' }}>DOCUMENT</div>
        <div style={{ display: 'flex', gap: 4 }}>
          <button onClick={undo} style={{ ...btn, flex: 1 }} title="⌘Z">undo</button>
          <button onClick={redo} style={{ ...btn, flex: 1 }} title="⌘⇧Z">redo</button>
        </div>
        <label style={{ ...btn, display: 'block', textAlign: 'center', marginTop: 4 }}>
          import design.json
          <input type="file" accept="application/json" style={{ display: 'none' }} onChange={(e) => e.target.files[0] && importDoc(e.target.files[0])} />
        </label>
        <button onClick={() => { if (confirm('Reset to an empty document?')) { apply(() => newDoc()); setSelectedId('root') } }}
          style={{ ...btn, width: '100%', marginTop: 4 }}>reset</button>
      </div>

      {/* ---- centre ---- */}
      <div style={{ overflow: 'auto', display: 'flex', flexDirection: 'column', alignItems: 'center', padding: '10px 0 40px' }}>
        <div style={{ display: 'flex', gap: 6, marginBottom: 8, alignItems: 'center' }}>
          {VP_ORDER.map((v) => (
            <button key={v} onClick={() => setVp(v)}
              style={{ ...btn, padding: '5px 10px', background: vp === v ? '#16151a' : '#fff', color: vp === v ? '#fff' : '#3c3a44' }}>
              {v} · {VIEWPORTS[v]}
            </button>
          ))}
          <select value={zoom} onChange={(e) => setZoom(e.target.value)} style={{ ...btn, marginLeft: 6 }}>
            {['fit', '1', '0.75', '0.5'].map((z) => <option key={z} value={z}>{z === 'fit' ? 'fit' : `${z * 100}%`}</option>)}
          </select>
          <button onClick={exportDoc} style={{ ...btn, padding: '5px 12px', marginLeft: 6, border: 0, background: '#2f4dd0', color: '#fff', fontWeight: 700 }}>
            ↓ design.json
          </button>
        </div>

        {/* breadcrumb — canvas clicks land deep, this climbs back out */}
        <div style={{ ...P, marginBottom: 8, color: '#7d7669', display: 'flex', gap: 4, flexWrap: 'wrap', maxWidth: 700, justifyContent: 'center' }}>
          {crumbs.map((c) => (
            <span key={c.id}>
              <a onClick={() => setSelectedId(c.id)} style={{ cursor: 'pointer', textDecoration: 'underline' }}>{c.name}</a> ›
            </span>
          ))}
          <b style={{ color: '#16151a' }}>{selected.name}</b>
          {crumbs.length > 0 && <span style={{ opacity: 0.6 }}>· esc to go up</span>}
        </div>

        {overriding && (
          <div style={{ ...P, color: '#8a5a00', background: '#fff6e2', border: '1px solid #f0dcae', padding: '4px 10px', borderRadius: 3, marginBottom: 8 }}>
            editing <b>{vp}</b> overrides — cascades to narrower viewports
          </div>
        )}

        {/* `zoom` (not transform) so the scaled canvas still occupies real layout
            space and the scroll container behaves. Compiled output is unaffected —
            reference renders are headless at true viewport width. */}
        <div style={{ width: VIEWPORTS[vp], zoom: zoomScale, boxShadow: '0 2px 20px rgba(0,0,0,.10)', background: '#faf8f5' }}>
          <Renderer doc={doc} vp={vp} selectedId={selectedId} onSelect={setSelectedId} />
        </div>
      </div>

      {/* ---- right ---- */}
      <div style={{ ...panel, borderRight: 0, borderLeft: '1px solid #e4e0da' }}>
        <div style={{ ...P, fontWeight: 700, marginBottom: 8 }}>{selected.type.toUpperCase()} · {selected.id.slice(0, 8)}</div>
        <Field label="name"><Txt v={selected.name} on={(v) => apply((d) => ({ ...d, root: updateNode(d.root, selected.id, { name: v }) }))} /></Field>

        {selected.type === 'section' && <>
          <Field label="pad top"><Num v={view.padTop} on={(v) => set({ padTop: v })} /></Field>
          <Field label="pad bottom"><Num v={view.padBottom} on={(v) => set({ padBottom: v })} /></Field>
          <Field label="pad x"><Num v={view.padX} on={(v) => set({ padX: v })} /></Field>
          <Field label="max width"><Num v={view.maxWidth} on={(v) => set({ maxWidth: v })} /></Field>
          <Field label="background"><Txt v={view.background} on={(v) => set({ background: v })} /></Field>
        </>}

        {(selected.type === 'stack' || selected.type === 'row') && <>
          <Field label="direction"><Sel v={view.direction || (selected.type === 'row' ? 'row' : 'column')} on={(v) => set({ direction: v })} opts={['row', 'column']} /></Field>
          <Field label="gap"><Num v={view.gap} on={(v) => set({ gap: v })} /></Field>
          <Field label="align"><Sel v={view.align} on={(v) => set({ align: v })} opts={['stretch', 'flex-start', 'center', 'flex-end', 'baseline']} /></Field>
          <Field label="justify"><Sel v={view.justify} on={(v) => set({ justify: v })} opts={['flex-start', 'center', 'flex-end', 'space-between']} /></Field>
          <Field label="width"><Sel v={view.widthMode} on={(v) => set({ widthMode: v })} opts={['fill', 'hug', 'fixed']} /></Field>
          {view.widthMode === 'fixed' && <Field label="w px"><Num v={view.width} on={(v) => set({ width: v })} /></Field>}
          {selected.type === 'row' && <Field label="ratio"><Txt v={view.ratio} on={(v) => set({ ratio: v })} /></Field>}
          <Field label="background"><Txt v={view.background} on={(v) => set({ background: v })} /></Field>
          <Field label="radius"><Num v={view.radius} on={(v) => set({ radius: v })} /></Field>
          <Field label="pad y"><Num v={view.padY} on={(v) => set({ padY: v })} /></Field>
          <Field label="pad x"><Num v={view.padX} on={(v) => set({ padX: v })} /></Field>
        </>}

        {selected.type === 'text' && <>
          <Field label="text"><textarea value={view.text} onChange={(e) => set({ text: e.target.value })} rows={3} style={inp} /></Field>
          <Field label="role"><Sel v={view.role} on={(v) => set({ role: v })} opts={TYPE_ROLES} /></Field>
          <Field label="family"><Txt v={view.family} on={(v) => set({ family: v })} /></Field>
          <Field label="size"><Num v={view.fontSize} on={(v) => set({ fontSize: v })} step={0.5} /></Field>
          <Field label="weight"><Sel v={String(view.fontWeight)} on={(v) => set({ fontWeight: +v })} opts={['200', '300', '400', '500', '600', '700', '800']} /></Field>
          <Field label="line-height"><Num v={view.lineHeight} on={(v) => set({ lineHeight: v })} step={0.01} /></Field>
          <Field label="tracking em"><Num v={view.tracking} on={(v) => set({ tracking: v })} step={0.001} /></Field>
          <Field label="measure ch"><Num v={view.measure} on={(v) => set({ measure: v })} /></Field>
          <Field label="align"><Sel v={view.align} on={(v) => set({ align: v })} opts={['left', 'center', 'right']} /></Field>
          <Field label="color"><Txt v={view.color} on={(v) => set({ color: v })} /></Field>
          <Field label="italic"><input type="checkbox" checked={!!view.italic} onChange={(e) => set({ italic: e.target.checked })} /></Field>
        </>}

        {selected.type === 'image' && <>
          <Field label="photo"><input type="file" accept="image/*" onChange={(e) => e.target.files[0] && upload(e.target.files[0])} style={{ ...P, width: '100%' }} /></Field>
          <Field label="alt"><Txt v={view.alt} on={(v) => set({ alt: v })} /></Field>
          <Field label="aspect"><Num v={view.aspect} on={(v) => set({ aspect: v })} step={0.01} /></Field>
          <Field label="fit"><Sel v={view.fit} on={(v) => set({ fit: v })} opts={['cover', 'contain']} /></Field>
          <Field label="focal"><Txt v={view.focal} on={(v) => set({ focal: v })} /></Field>
          <Field label="radius"><Num v={view.radius} on={(v) => set({ radius: v })} /></Field>
          <Field label="width"><Sel v={view.widthMode} on={(v) => set({ widthMode: v })} opts={['fill', 'fixed']} /></Field>
          {view.widthMode === 'fixed' && <Field label="w px"><Num v={view.width} on={(v) => set({ width: v })} /></Field>}
        </>}

        {selected.type === 'button' && <>
          <Field label="text"><Txt v={view.text} on={(v) => set({ text: v })} /></Field>
          <Field label="size"><Num v={view.fontSize} on={(v) => set({ fontSize: v })} /></Field>
          <Field label="weight"><Sel v={String(view.fontWeight)} on={(v) => set({ fontWeight: +v })} opts={['400', '500', '600', '700']} /></Field>
          <Field label="pad y"><Num v={view.padY} on={(v) => set({ padY: v })} /></Field>
          <Field label="pad x"><Num v={view.padX} on={(v) => set({ padX: v })} /></Field>
          <Field label="radius"><Num v={view.radius} on={(v) => set({ radius: v })} /></Field>
          <Field label="bg"><Txt v={view.background} on={(v) => set({ background: v })} /></Field>
          <Field label="color"><Txt v={view.color} on={(v) => set({ color: v })} /></Field>
        </>}

        <div style={{ ...P, fontWeight: 700, margin: '14px 0 6px', color: '#2f4dd0' }}>CRAFT</div>
        <Field label="space after" dim><Num v={view.spaceAfter} on={(v) => set({ spaceAfter: v })} /></Field>
        <Field label="bleed L" dim><Num v={view.bleed?.left} on={(v) => setDeep('bleed', { left: v })} /></Field>
        <Field label="bleed R" dim><Num v={view.bleed?.right} on={(v) => setDeep('bleed', { right: v })} /></Field>
        <Field label="pull top" dim><Num v={view.pull?.top} on={(v) => setDeep('pull', { top: v })} /></Field>
        <Field label="pull left" dim><Num v={view.pull?.left} on={(v) => setDeep('pull', { left: v })} /></Field>
        <Field label="nudge x" dim><Num v={view.nudge?.x} on={(v) => setDeep('nudge', { x: v })} step={0.5} /></Field>
        <Field label="nudge y" dim><Num v={view.nudge?.y} on={(v) => setDeep('nudge', { y: v })} step={0.5} /></Field>
        <Field label="self x" dim><Sel v={view.selfX || 'start'} on={(v) => set({ selfX: v })} opts={['start', 'center', 'end', 'stretch']} /></Field>
        <Field label="z" dim><Num v={view.z} on={(v) => set({ z: v })} /></Field>

        <div style={{ ...P, fontWeight: 700, margin: '14px 0 6px', color: '#2f4dd0' }}>SHADOW LAYERS</div>
        {(view.shadow || []).map((l, i) => (
          <div key={i} style={{ display: 'grid', gridTemplateColumns: 'repeat(3,1fr) 1.4fr auto', gap: 3, marginBottom: 3 }}>
            {['x', 'y', 'blur'].map((k) => (
              <input key={k} type="number" value={l[k]} title={k} style={{ ...inp, padding: '3px' }}
                onChange={(e) => set({ shadow: view.shadow.map((s, j) => j === i ? { ...s, [k]: +e.target.value } : s) })} />
            ))}
            <input value={l.color} title="color" style={{ ...inp, padding: '3px' }}
              onChange={(e) => set({ shadow: view.shadow.map((s, j) => j === i ? { ...s, color: e.target.value } : s) })} />
            <button onClick={() => set({ shadow: view.shadow.filter((_, j) => j !== i) })} style={btn}>×</button>
          </div>
        ))}
        <button onClick={() => set({ shadow: [...(view.shadow || []), { x: 0, y: 4, blur: 12, spread: 0, color: 'rgba(22,21,26,.10)' }] })}
          style={{ ...btn, width: '100%', marginTop: 4 }}>+ layer</button>
      </div>
    </div>
  )
}
