// Headless reference render. Same Renderer as the canvas — that identity is
// what makes the shipped reference/*.png the ground truth for the verifier.
import { createRoot } from 'react-dom/client'
import { Renderer } from './Renderer.jsx'

const vp = new URLSearchParams(location.search).get('vp') || 'expanded'
const doc = await fetch('/design.json').then((r) => r.json())

createRoot(document.getElementById('root')).render(<Renderer doc={doc} vp={vp} />)
