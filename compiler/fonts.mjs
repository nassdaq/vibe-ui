// FONT RESOLUTION
//
// Type metrics are the deepest reproduction risk: if the target machine lacks
// the family, every line breaks differently and the whole vertical rhythm
// drifts. A package that names a font but does not carry it is not portable.
//
// Families available from Google Fonts are downloaded as woff2 and shipped
// inside the package with @font-face rules pointing at relative paths. Families
// that are not (system faces, licensed foundry fonts) are recorded honestly as
// unresolved, with their fallback chain and an explicit warning — silence there
// would be the same mistake as an expiring asset URL.

import { writeFileSync, mkdirSync } from 'node:fs'

const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
const KEEP_SUBSETS = new Set(['latin', 'latin-ext'])

// Faces the browser resolves locally; never fetched, never packaged.
const SYSTEM = /^(system-ui|-apple-system|serif|sans-serif|monospace|Helvetica|Helvetica Neue|Arial|Georgia|Times|Times New Roman|Palatino|Iowan Old Style|Courier|Menlo|SF Pro|Segoe UI)$/i

const FALLBACK = {
  serif: 'Georgia, "Times New Roman", serif',
  sans: '"Helvetica Neue", Helvetica, Arial, sans-serif',
}
const guessGeneric = (family) => /serif|georgia|palatino|iowan|times|garamond|playfair|lora|merriweather/i.test(family) ? 'serif' : 'sans'

// The stack must LEAD with the family. Emitting only the substitutes means a
// consumer that follows the chain literally never requests the real face — the
// machine may well have it installed. That is the difference between "use this,
// or these if it is missing" and "do not use this".
const stackFor = (family) => {
  const seen = new Set()
  return [`"${family}"`, ...FALLBACK[guessGeneric(family)].split(',').map((s) => s.trim())]
    .filter((f) => { const k = f.replace(/"/g, '').toLowerCase(); return seen.has(k) ? false : seen.add(k) })
    .join(', ')
}

export async function resolveFonts({ families, weights, outDirs }) {
  const resolved = []
  const unresolved = []
  const faces = []

  for (const family of families) {
    if (SYSTEM.test(family)) {
      unresolved.push({ family, reason: 'system or foundry face — not distributable', fontFamily: stackFor(family) })
      continue
    }
    const wanted = [...new Set(weights)].sort((a, b) => a - b)
    const url = `https://fonts.googleapis.com/css2?family=${encodeURIComponent(family)}:wght@${wanted.join(';')}&display=swap`
    let css
    try {
      const res = await fetch(url, { headers: { 'User-Agent': UA } })
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      css = await res.text()
    } catch (e) {
      unresolved.push({ family, reason: `not available from Google Fonts (${e.message})`, fontFamily: stackFor(family) })
      continue
    }

    // Blocks are preceded by a /* subset */ comment; keep only latin ranges.
    const blocks = css.split(/\/\*\s*([\w-]+)\s*\*\//).slice(1)
    let kept = 0
    for (let i = 0; i < blocks.length; i += 2) {
      const subset = blocks[i]
      const body = blocks[i + 1] || ''
      if (!KEEP_SUBSETS.has(subset)) continue
      const src = body.match(/url\((https:\/\/[^)]+\.woff2)\)/)
      const weight = body.match(/font-weight:\s*(\d+)/)
      const style = body.match(/font-style:\s*(\w+)/)
      const range = body.match(/unicode-range:\s*([^;]+);/)
      if (!src) continue

      const file = `fonts/${family.replace(/\s+/g, '')}-${weight?.[1] || 400}-${subset}.woff2`
      const bytes = Buffer.from(await (await fetch(src[1], { headers: { 'User-Agent': UA } })).arrayBuffer())
      for (const d of outDirs) {
        mkdirSync(`${d}/fonts`, { recursive: true })
        writeFileSync(`${d}/${file}`, bytes)
      }
      faces.push({ family, weight: +(weight?.[1] || 400), style: style?.[1] || 'normal', file, bytes: bytes.length, unicodeRange: range?.[1]?.trim() || null })
      kept++
    }
    if (kept) resolved.push({ family, faces: kept })
    else unresolved.push({ family, reason: 'no latin subset returned', fontFamily: stackFor(family) })
  }

  // Two stylesheets: relative paths for the package, absolute for the dev server
  // that renders the reference — the reference must use the SAME bytes an
  // implementer will get, or it is not ground truth.
  const rules = (prefix) => faces.map((f) => `@font-face {
  font-family: '${f.family}';
  font-style: ${f.style};
  font-weight: ${f.weight};
  font-display: block;
  src: url(${prefix}${f.file}) format('woff2');${f.unicodeRange ? `\n  unicode-range: ${f.unicodeRange};` : ''}
}`).join('\n')

  return {
    manifest: {
      resolved, unresolved, faces,
      warning: unresolved.length
        ? `${unresolved.length} family(ies) are not packaged. Use the stated fontFamily stack verbatim — it names the real face first. Reproduction depends on that face being installed on the target machine; line breaking and vertical rhythm will drift if it is not.`
        : null,
    },
    packageCss: rules(''),
    devCss: rules('/'),
  }
}
