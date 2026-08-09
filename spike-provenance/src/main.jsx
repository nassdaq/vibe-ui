import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { Reference } from './pages/Reference.jsx'
import { Bespoke } from './pages/Bespoke.jsx'

const page = new URLSearchParams(location.search).get('page')
const Page = page === 'bespoke' ? Bespoke : Reference

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <Page />
  </StrictMode>
)
