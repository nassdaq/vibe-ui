# vibe-ui — a UI compiler for landing pages

Designer designs normally. Compiler reads the document and emits a package rich
enough that a coding agent reproduces the page exactly. No annotation step.

```
npm install
npm run dev          # editor at localhost:5173
node compiler/seed.mjs        # seed a sample design (Ledgerline)
node compiler/compile.mjs     # design.json -> package/ + package.zip
node bench/measure.mjs        # designed-vs-default craft delta
```

## Layout

```
editor/            small canvas. DOM-based, real flex/grid — no x/y coordinates
  src/model.js       document model + responsive cascade
  src/Renderer.jsx   SHARED by canvas and headless reference render
  src/App.jsx        tree, inspector, viewport switcher
compiler/
  compile.mjs        emits the package
  seed.mjs           sample design
  SKILL.template.md  agent instructions shipped inside the package
bench/               craft-delta measurement (designed vs default AI output)
spike-provenance/    shelved: React fiber component-provenance probe
package/             compiler output
```

## Why the editor is DOM-based

The canvas and the reference renders run the *same* `Renderer.jsx` in a browser.
So `reference/*.png` is by construction what the designer saw, and "matches
exactly" is a pixel comparison rather than an opinion. A vector-canvas tool
cannot make that claim.

## The package

| file | carries |
|---|---|
| `layout.json` | structure as relations + `craft` blocks (bleed, overlap, optical offsets, intra-stack rhythm) |
| `type.json` | family, size, weight, line-height, tracking, measure per node |
| `spacing.json` | section rhythm enumerated — deliberately not a scale |
| `color.json` `effects.json` | palette; shadows as ordered layer lists |
| `motion.json` | explicit; `intentionalAbsence: true` means add none |
| `responsive.json` | per-viewport overrides, mobile-first cascade |
| `content.json` | verbatim copy + what must NOT exist |
| `assets.json` `assets/` | files with checksums, aspect, focal point |
| `reference/` | ground-truth renders at 1440 / 900 / 480 |
| `SKILL.md` | agent instructions: reproduce, do not improve |
