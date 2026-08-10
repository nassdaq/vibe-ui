// Headless reference render. Same Renderer as the canvas — that identity is
// what makes the shipped reference/*.png the ground truth for the verifier.
import { createRoot } from 'react-dom/client'
import { Renderer } from './Renderer.jsx'

const vp = new URLSearchParams(location.search).get('vp') || 'expanded'

// Load the packaged faces before rendering, so the reference is produced with
// the SAME bytes an implementer receives rather than whatever happens to be
// installed locally. font-display:block plus document.fonts.ready prevents a
// fallback-metric flash being captured in the screenshot.
if ((await fetch('/fonts.css', { method: 'HEAD' }).catch(() => null))?.ok) {
  const link = Object.assign(document.createElement('link'), { rel: 'stylesheet', href: '/fonts.css' })
  document.head.appendChild(link)
  await new Promise((r) => { link.onload = r; link.onerror = r })
  await document.fonts.ready
}

const doc = await fetch('/design.json').then((r) => r.json())

createRoot(document.getElementById('root')).render(<Renderer doc={doc} vp={vp} />)
