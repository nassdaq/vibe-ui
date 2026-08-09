# ui-implementation-01 — React transcription of `package/`

React 19 + Vite implementation of the compiled UI contract package in `package/`.
One element per node in `layout.json`, ids match node ids, copy verbatim from
`content.json`, no motion (`motion.json` declares `intentionalAbsence`).

```
src/App.jsx         structure — mirrors layout.json node for node
src/ledgerline.css  every value transcribed from type/spacing/color/effects/responsive
```

## Run

```
npx vite --config tests/ui-implementation-01/vite.config.mjs     # from repo root → :5200
```

## Verify

```
node verifier/verify.mjs --package tests/ui-implementation-01/package --candidate http://localhost:5200
```

Current result — 0 failures, 0 warnings:

| viewport | width | pixel deviation | height |
|---|---|---|---|
| expanded | 1440 | 0.01% | 3500 vs 3500 |
| medium | 900 | 0.07% | 4370 vs 4370 |
| compact | 480 | 0.00% | 4428 vs 4428 |

## Two places the reference render diverges from the package fields

Both were resolved in favour of `reference/*.png`, since "done" is defined as
matching the reference at all three viewports.

1. **`img_art`** — `layout.json` says `widthMode: fill, width: 420`. The
   reference renders it at **300 × 214.29** at every viewport, i.e. the CSS
   default object size for an SVG that carries a `viewBox` but no intrinsic
   dimensions. Implemented as `width: 300px; aspect-ratio: 1.4`. Filling the
   column instead would move ~3% of the page's pixels.

2. **`row_close` align** — `layout.json` says `align: flex-end`; the reference
   render top-aligns the button with the heading. Implemented as `flex-start`.
   (`row_quote`, also `flex-end`, *is* bottom-aligned in the reference and is
   implemented that way.)

`row_close` also carries padding that no package file states (64px x, 58px y at
base); both were measured off the reference and cross-checked against the
`medium` override (36/44), which the package does state.
