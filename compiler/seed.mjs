// Authors the Ledgerline page in the editor's document model, so the compiler
// has a real design to compile. Deterministic ids for stable diffs.
import { writeFileSync } from 'node:fs'

const D = { spaceAfter: 0, selfX: 'start', bleed: { left: 0, right: 0 }, nudge: { x: 0, y: 0 }, pull: { top: 0, left: 0 }, z: 0, shadow: [], responsive: {}, children: [] }
const S = (id, name, p) => ({ ...D, id, type: 'section', name, padTop: 0, padBottom: 0, padX: 32, maxWidth: 1120, background: '', ...p })
const BOX = { background: '', radius: 0, padY: 0, padX: 0 }
const K = (id, p) => ({ ...D, ...BOX, id, type: 'stack', name: 'Stack', direction: 'column', gap: 24, align: 'stretch', justify: 'flex-start', widthMode: 'fill', ...p })
const W = (id, p) => ({ ...D, ...BOX, id, type: 'row', name: 'Row', direction: 'row', gap: 32, align: 'flex-start', justify: 'flex-start', widthMode: 'fill', wrap: false, ratio: '', ...p })

const ART = 'data:image/svg+xml;base64,' + Buffer.from(`<svg viewBox="0 0 420 300" xmlns="http://www.w3.org/2000/svg"><rect width="420" height="300" fill="#efe9e0"/><rect x="28" y="30" width="150" height="11" rx="2" fill="#c9c0b4"/><rect x="28" y="56" width="96" height="9" rx="2" fill="#d8d1c7"/><rect x="28" y="104" width="364" height="1" fill="#dbd4c9"/><rect x="28" y="126" width="204" height="9" rx="2" fill="#d8d1c7"/><rect x="330" y="126" width="62" height="9" rx="2" fill="#d8d1c7"/><rect x="28" y="156" width="176" height="9" rx="2" fill="#d8d1c7"/><rect x="342" y="156" width="50" height="9" rx="2" fill="#d8d1c7"/><rect x="28" y="186" width="192" height="9" rx="2" fill="#d8d1c7"/><rect x="336" y="186" width="56" height="9" rx="2" fill="#d8d1c7"/><rect x="28" y="228" width="364" height="1" fill="#dbd4c9"/><rect x="286" y="248" width="106" height="13" rx="2" fill="#2f4dd0" opacity=".82"/></svg>`).toString('base64')
const T = (id, text, p) => ({ ...D, id, type: 'text', name: 'Text', text, role: 'body', family: 'Helvetica Neue', fontSize: 17, fontWeight: 400, lineHeight: 1.65, tracking: 0, measure: 60, align: 'left', color: '#16151a', italic: false, ...p })
const I = (id, p) => ({ ...D, id, type: 'image', name: 'Image', src: '', alt: '', aspect: 1.4, radius: 6, widthMode: 'fill', width: 420, fit: 'cover', focal: '50% 50%', ...p })
const B = (id, text, p) => ({ ...D, id, type: 'button', name: 'Button', text, href: '#', family: 'Helvetica Neue', fontSize: 16, fontWeight: 500, tracking: 0, padY: 15, padX: 26, radius: 3, background: '#16151a', color: '#faf8f5', ...p })

const SERIF = 'Iowan Old Style'
const SHADOW3 = [
  { x: 0, y: 2, blur: 4, spread: 0, color: 'rgba(22,21,26,.06)' },
  { x: 0, y: 12, blur: 26, spread: 0, color: 'rgba(22,21,26,.10)' },
  { x: 0, y: 34, blur: 70, spread: 0, color: 'rgba(22,21,26,.13)' },
]

const doc = {
  version: 1,
  meta: { name: 'Ledgerline', viewports: { expanded: 1440, medium: 900, compact: 480 } },
  motion: [], // deliberately none
  root: {
    ...D, id: 'root', type: 'section', name: 'Page',
    padTop: 0, padBottom: 0, padX: 0, maxWidth: 0, background: '#faf8f5',
    children: [
      // ---------- hero ----------
      S('sec_hero', 'Hero', {
        padTop: 88, padBottom: 132,
        children: [
          W('row_hero', {
            ratio: '7 5', gap: 56, align: 'flex-start',
            responsive: { medium: { ratio: '', direction: 'column', gap: 40 }, compact: { gap: 32 } },
            children: [
              K('stk_copy', {
                gap: 0,
                children: [
                  T('t_eyebrow', 'Invoicing, unbothered', { role: 'eyebrow', fontSize: 13, fontWeight: 600, tracking: 0.09, color: '#2f4dd0', lineHeight: 1.4, measure: 0, spaceAfter: 20 }),
                  T('t_h1', 'Get paid without chasing anyone.', {
                    role: 'display', family: SERIF, fontSize: 67, fontWeight: 400, lineHeight: 1.04,
                    tracking: -0.021, measure: 11, spaceAfter: 26,
                    responsive: { medium: { fontSize: 46 }, compact: { fontSize: 37 } },
                  }),
                  T('t_lead', 'Ledgerline writes the reminder, tracks the payment and files the receipt. You keep designing.', {
                    role: 'lead', fontSize: 21, fontWeight: 300, lineHeight: 1.55, color: '#56525f', measure: 46, spaceAfter: 36,
                    responsive: { medium: { fontSize: 19 } },
                  }),
                  W('row_cta', {
                    gap: 22, align: 'center', widthMode: 'hug',
                    children: [
                      B('btn_hero', 'Start free', { shadow: [
                        { x: 0, y: 1, blur: 1, spread: 0, color: 'rgba(22,21,26,.10)' },
                        { x: 0, y: 4, blur: 10, spread: 0, color: 'rgba(22,21,26,.09)' },
                        { x: 0, y: 14, blur: 34, spread: 0, color: 'rgba(22,21,26,.11)' },
                      ] }),
                      T('t_note', 'No card. 14 days.', { fontSize: 14.5, color: '#56525f', measure: 0, lineHeight: 1.4 }),
                    ],
                  }),
                ],
              }),
              K('stk_art', {
                gap: 0,
                bleed: { left: 0, right: 130 },      // art escapes the container
                nudge: { x: 0, y: 14 },              // optical: sits slightly low
                responsive: { medium: { bleed: { left: 0, right: 32 } }, compact: { bleed: { left: 0, right: 22 } } },
                children: [
                  I('img_art', { src: ART, aspect: 1.4, radius: 6, shadow: SHADOW3, alt: 'Invoice, sent and settled' }),
                  K('card_stat', {
                    gap: 2, widthMode: 'fixed', width: 216, z: 2,
                    pull: { top: 46, left: 64 },      // deliberate overlap onto the art
                    background: '#ffffff', radius: 4, padY: 18, padX: 22,
                    shadow: [
                      { x: 0, y: 2, blur: 3, spread: 0, color: 'rgba(22,21,26,.05)' },
                      { x: 0, y: 10, blur: 24, spread: 0, color: 'rgba(22,21,26,.10)' },
                    ],
                    responsive: { compact: { width: 178, pull: { top: 34, left: 0 } } },
                    children: [
                      T('t_stat', '11 days', { fontSize: 30, fontWeight: 600, tracking: -0.015, lineHeight: 1.2, measure: 0 }),
                      T('t_statsub', 'faster payment, median', { fontSize: 14, color: '#56525f', lineHeight: 1.4, measure: 0 }),
                    ],
                  }),
                ],
              }),
            ],
          }),
        ],
      }),

      // ---------- value props ----------
      S('sec_props', 'Props', {
        padTop: 0, padBottom: 104,
        children: [
          K('stk_props', {
            gap: 44,
            children: [
              T('t_h2', 'Built for people who bill by the project.', {
                role: 'h2', family: SERIF, fontSize: 38, fontWeight: 400, lineHeight: 1.15, tracking: -0.014, measure: 20,
                responsive: { medium: { fontSize: 31 } },
              }),
              K('stk_prop1', {
                gap: 11,
                children: [
                  T('t_p1h', "Reminders that don't sound like you wrote them at 1am", { role: 'h3', fontSize: 23, fontWeight: 600, tracking: -0.008, lineHeight: 1.3, measure: 60, nudge: { x: -2, y: 0 }, spaceAfter: 11 }),
                  T('t_p1b', 'Escalating tone, sent on your schedule, paused the moment money lands. Nothing goes out that you would not have signed.', { color: '#56525f', measure: 54 }),
                ],
              }),
              W('row_props', {
                ratio: '1 1', gap: 72,
                responsive: { medium: { ratio: '', direction: 'column', gap: 44 } },
                children: [
                  K('stk_prop2', { gap: 11, children: [
                    T('t_p2h', 'Retainers that roll themselves', { role: 'h3', fontSize: 23, fontWeight: 600, tracking: -0.008, lineHeight: 1.3, measure: 60 }),
                    T('t_p2b', 'Recurring scope, automatic proration, and a running balance the client can actually read.', { color: '#56525f', measure: 54 }),
                  ] }),
                  K('stk_prop3', { gap: 11, children: [
                    T('t_p3h', 'Books that close in an afternoon', { role: 'h3', fontSize: 23, fontWeight: 600, tracking: -0.008, lineHeight: 1.3, measure: 60 }),
                    T('t_p3b', 'Every receipt matched and categorised, exported the way your accountant already asks for it.', { color: '#56525f', measure: 54 }),
                  ] }),
                ],
              }),
            ],
          }),
        ],
      }),

      // ---------- quote ----------
      S('sec_quote', 'Quote', {
        padTop: 0, padBottom: 138,
        children: [
          W('row_quote', {
            ratio: '8 4', gap: 48, align: 'flex-end',
            responsive: { medium: { ratio: '', direction: 'column', gap: 24, align: 'stretch' } },
            children: [
              T('t_quote', '"I stopped budgeting a day a month for invoice admin. That day went back into client work — it paid for the tool eleven times over."', {
                family: SERIF, fontSize: 27, lineHeight: 1.42, tracking: -0.009, measure: 52,
                nudge: { x: -6, y: 0 },   // optical: hanging quote mark
                responsive: { compact: { fontSize: 21 } },
              }),
              K('stk_cite', { gap: 0, justify: 'flex-end', children: [
                T('t_citename', 'Ama Serwaa', { fontSize: 15, fontWeight: 600, lineHeight: 1.5, measure: 0 }),
                T('t_citerole', 'Brand designer, Accra', { fontSize: 15, color: '#56525f', lineHeight: 1.5, measure: 0 }),
              ] }),
            ],
          }),
        ],
      }),

      // ---------- close ----------
      S('sec_close', 'Close', {
        padTop: 0, padBottom: 96,
        children: [
          W('row_close', {
            ratio: '6 4', gap: 40, align: 'flex-end', background: '#16151a',
            radius: 5, padY: 58, padX: 64,
            responsive: { medium: { ratio: '', direction: 'column', gap: 28, align: 'stretch', padY: 44, padX: 36 } },
            children: [
              T('t_h2close', 'Send your first invoice tonight.', { role: 'h2', family: SERIF, fontSize: 38, fontWeight: 400, lineHeight: 1.15, tracking: -0.014, measure: 16, color: '#faf8f5', responsive: { medium: { fontSize: 31 } } }),
              B('btn_close', 'Start free', { background: '#faf8f5', color: '#16151a', selfX: 'end', widthMode: 'hug' }),
            ],
          }),
        ],
      }),
    ],
  },
}

writeFileSync('compiler/design.json', JSON.stringify(doc, null, 2))
console.log('wrote compiler/design.json')
