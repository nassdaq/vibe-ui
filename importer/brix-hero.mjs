// Figma → document model, mapped from a real third-party file:
// "Topographic Lines - Patterns | BRIX Templates (Community)" node 1901:271.
//
// Extraction is manual this once; a plugin would automate it. The point is to
// test the MAPPING RULES against a design nobody here authored.
//
//   Figma auto-layout frame (VERTICAL, itemSpacing, counterAxisAlignItems)
//        -> stack { gap, align }
//   Figma text (fontSize, weight, lineHeight px, fills)
//        -> text { fontSize, fontWeight, lineHeight ratio, color }
//   Figma frame w/ padding + cornerRadius + fill + child text
//        -> button
//   Figma absolutely-placed siblings inside a frame
//        -> row + nudge  (see LOGO note)

import { writeFileSync, readFileSync } from 'node:fs'

// Figma asset URLs expire in ~7 days, so the package must carry the bytes.
const inline = (f) => 'data:image/svg+xml;base64,' + readFileSync(`importer/assets/${f}`).toString('base64')

const D = { spaceAfter: 0, selfX: 'start', bleed: { left: 0, right: 0 }, nudge: { x: 0, y: 0 }, pull: { top: 0, left: 0 }, z: 0, shadow: [], responsive: {}, children: [] }
const BOX = { background: '', radius: 0, padY: 0, padX: 0 }
const S = (id, p) => ({ ...D, id, type: 'section', name: id, padTop: 0, padBottom: 0, padX: 32, maxWidth: 1236, background: '', ...p })
const K = (id, p) => ({ ...D, ...BOX, id, type: 'stack', name: id, direction: 'column', gap: 24, align: 'stretch', justify: 'flex-start', widthMode: 'fill', ...p })
const W = (id, p) => ({ ...D, ...BOX, id, type: 'row', name: id, direction: 'row', gap: 32, align: 'flex-start', justify: 'flex-start', widthMode: 'fill', wrap: false, ratio: '', ...p })
const T = (id, text, p) => ({ ...D, id, type: 'text', name: id, text, role: 'body', family: 'Inter', fontSize: 17, fontWeight: 400, lineHeight: 1.65, tracking: 0, measure: 0, align: 'left', color: '#0d0a2c', italic: false, ...p })
const I = (id, p) => ({ ...D, id, type: 'image', name: id, src: '', alt: '', aspect: 1, radius: 0, widthMode: 'fixed', width: 100, fit: 'contain', focal: '50% 50%', ...p })
const B = (id, text, p) => ({ ...D, id, type: 'button', name: id, text, href: '#', family: 'Inter', fontSize: 16, fontWeight: 700, tracking: 0, padY: 15, padX: 26, radius: 4, background: '#4a3aff', color: '#ffffff', ...p })

// Figma design tokens, read straight out of the file's published styles
const TOK = { primary: '#4a3aff', ink: '#0d0a2c', body: '#667394', inkMid: '#170f49', white: '#ffffff' }

const LOGO_MARK = inline('brix-isologo.svg')
const LOGO_WORD = inline('brix-wordmark.svg')

const doc = {
  version: 1,
  meta: { name: 'BRIX hero (imported from Figma)', viewports: { expanded: 1440, medium: 900, compact: 480 } },
  motion: [],
  source: { tool: 'figma', fileKey: '9gEGz7n5fQ4YLV4SIStGEP', nodeId: '1901:271', frameWidth: 1236.189 },
  root: {
    ...D, ...BOX, id: 'root', type: 'section', name: 'Page',
    padTop: 0, padBottom: 0, padX: 0, maxWidth: 0, background: '#f8f8fd',
    children: [
      S('sec_hero', {
        padTop: 94, padBottom: 94, maxWidth: 1236, padX: 0,
        children: [
          // frame "40px": VERTICAL auto-layout, itemSpacing 40, counterAxis CENTER
          K('stk_40', {
            gap: 40, align: 'center',
            children: [
              K('stk_28', {
                gap: 28, align: 'center', widthMode: 'hug',
                children: [
                  // LOGO: in Figma these two vectors are absolutely placed in one
                  // frame (ml 0 / ml 89.35, mt 0 / mt 9.7). Recovered as a row with
                  // gap 25.35 and a +4.22 optical nudge on the wordmark — the exact
                  // case where absolute layers must be re-derived as relations.
                  W('row_logo', {
                    gap: 25.35, align: 'center', widthMode: 'hug',
                    children: [
                      I('img_mark', { src: LOGO_MARK, width: 64, aspect: 1, alt: 'BRIX' }),
                      I('img_word', { src: LOGO_WORD, width: 397.54, aspect: 397.54 / 53.05, alt: 'brix templates', nudge: { x: 0, y: 4.22 } }),
                    ],
                  }),
                  K('stk_14', {
                    gap: 14, align: 'center', widthMode: 'hug',
                    children: [
                      T('t_title', 'Thanks for downloading our Figma cloneable', {
                        role: 'display', fontSize: 70, fontWeight: 800, lineHeight: 86 / 70,
                        color: TOK.ink, align: 'center', measure: 0, width: 874.33,
                      }),
                      // Mixed inline formatting — 6 style runs incl. two links.
                      T('t_para', '', {
                        role: 'lead', fontSize: 30, fontWeight: 400, lineHeight: 52 / 30,
                        color: TOK.body, align: 'center', measure: 0, width: 1236.19,
                        runs: [
                          { text: 'Thanks for downloading our ' },
                          { text: 'Topographic Patterns - Figma Cloneable Template', fontWeight: 700, color: TOK.inkMid },
                          { text: ', we hope it is useful for you. If you are looking for more amazing free Figma Templates, we recommend you to follow us in the ' },
                          { text: 'Figma Community', color: TOK.primary, href: 'https://www.figma.com/@brixtemplates' },
                          { text: ', or get one of  our premium website templates from ' },
                          { text: 'BRIXTemplates.com', color: TOK.primary, href: 'https://brixtemplates.com/figma' },
                          { text: '.' },
                        ],
                      }),
                    ],
                  }),
                ],
              }),
              // "Primary BTN": px 61.1 / py 37.6, radius 86.35, drop-shadow.
              // NOTE: the Figma button also contains a trailing arrow icon. The
              // button primitive has no slot for it — the icon is DROPPED.
              B('btn_primary', 'Browse templates', {
                fontSize: 25.85, fontWeight: 700, padY: 37.6, padX: 61.1, radius: 86.35,
                background: TOK.primary, color: TOK.white, href: 'https://brixtemplates.com/figma',
                shadow: [{ x: 0, y: 4.626, blur: 9.252, spread: 0, color: 'rgba(74,58,255,0.28)' }],
              }),
            ],
          }),
        ],
      }),
    ],
  },
}

writeFileSync('importer/design.json', JSON.stringify(doc, null, 2))
console.log('wrote importer/design.json')
