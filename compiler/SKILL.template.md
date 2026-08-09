# Implementing a UI Contract Package

You are given a compiled design package. Your job is to **reproduce it exactly**
in the target framework. This is a transcription task, not a design task.

## The one rule

**Reproduce. Do not improve.**

Every value in these files was chosen by a designer. Deviation is a bug, not a
refinement. Specifically — do not:

- round `27px` to `24px`, or snap any value to a spacing scale
- normalize `fontSize: 67` to the nearest step in a type scale
- centre something that is specified `align: left`
- replace the specified font family with a "similar" one
- collapse a two-family pairing into one family
- add `font-weight: 700` where `600` or `300` is specified
- drop `tracking` because it looks small
- add motion, hover states, gradients, icons, emoji, badges, or section
  subtitles that are not in `content.json`
- convert a bespoke arrangement into a symmetric 3-column card grid

## Files

| file | what it binds |
|---|---|
| `layout.json` | structure and relations. `gap`, `align`, `widthMode`, `ratio`. **Build the DOM with flex/grid from this file** — never absolute positioning, even though `resolved.json` reports x/y |
| `type.json` | family, size, weight, line-height, tracking, measure, colour per node |
| `spacing.json` | `sectionRhythm` is enumerated per section. It is **not** a scale — sections legitimately differ |
| `color.json` | the full palette. Use these values verbatim |
| `effects.json` | `shadow` is an **ordered layer list**. Render every layer, in order |
| `motion.json` | if `intentionalAbsence: true`, add **no** animation whatsoever |
| `responsive.json` | per-viewport overrides. **They cascade mobile-first: `compact` inherits `medium` inherits base.** Only listed nodes change |
| `content.json` | copy is **verbatim**. Do not shorten headings. `absent` lists what must not exist |
| `assets.json` | images with checksums, aspect, focal point, fit |
| `resolved.json` | **authoritative computed geometry** per viewport, keyed by node id: `x, y, w, h`, box-sizing, padding, margin, grid tracks, resolved font-size and line-height. `layout.json` says what was intended; this says what it computed to |
| `reference/` | ground-truth renders at each viewport. Treat as acceptance evidence, not as a source of measurements |

## `craft` blocks in layout.json

These carry the properties default AI output never produces. They are the
reason this package exists.

- **`bleed`** — the element deliberately extends past the container edge.
  Implement with negative margin. Do not clamp it to the container.
- **`overlap`** — deliberate negative margin creating z-layering. Keep the
  stated offset and `z`.
- **`opticalOffset`** — a sub-4px nudge the designer made by eye, marked
  `intentional: true`. **Never** normalize it away. It is not a mistake.

## When intent is ambiguous, `resolved.json` decides

Intent alone cannot settle every question — whether `maxWidth` includes the
gutters, how a `ratio` splits into tracks, whether a fixed `width` is border-box,
what `align` means once `direction` flips to column, where a `ch` measure lands
in pixels. Do not guess at any of these. Look the node up in `resolved.json` and
match the box.

If your render disagrees with `resolved.json`, your render is wrong.

## Method

1. Read `manifest.json` for viewports and capabilities.
2. Build structure from `layout.json` using flex/grid. One element per node.
3. Apply `type.json` per node — all of it, including `tracking` and `measure`.
4. Apply `spacing.json` per section. Do not unify the values.
5. Apply `effects.json` shadows as full layer stacks.
6. Apply `responsive.json` at the stated widths only.
7. Insert `content.json` text verbatim.
8. Compare against `reference/` at each viewport and correct until they match.

## Done means

Your render matches `reference/*.png` at all three viewports. Not "looks
similar" — matches. If something is off by 3px, that 3px was deliberate.
