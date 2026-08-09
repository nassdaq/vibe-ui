#!/usr/bin/env node
// vibeui — compile a design into a contract an agent can implement, then prove
// the implementation matches it.

import { spawn } from 'node:child_process'
import { writeFileSync, existsSync, mkdirSync, readFileSync, copyFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, resolve, join } from 'node:path'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const [, , cmd, ...argv] = process.argv
const flag = (name, fallback) => {
  const i = argv.indexOf(`--${name}`)
  return i > -1 ? (argv[i + 1]?.startsWith('--') ? true : argv[i + 1]) : fallback
}
const positional = argv.filter((a, i) => !a.startsWith('--') && !argv[i - 1]?.startsWith('--'))

const run = (script, args = []) => new Promise((res, rej) => {
  const p = spawn(process.execPath, [join(ROOT, script), ...args], { stdio: 'inherit', cwd: process.cwd() })
  p.on('close', (code) => (code === 0 ? res() : rej(Object.assign(new Error(`${script} exited ${code}`), { code }))))
})

const CONFIG = 'vibeui.config.json'
const readConfig = () => existsSync(CONFIG) ? JSON.parse(readFileSync(CONFIG, 'utf8')) : {}

const HELP = `
vibeui — design contract compiler

  vibeui init                       scaffold config and drop the agent skill into the repo
  vibeui import <figma-url>         Figma -> design.json     (needs FIGMA_TOKEN)
  vibeui responsive [--defaults]    infer reflow; asks only what it cannot derive
  vibeui compile                    design.json -> package/ + package.zip
  vibeui verify <url|path>          conformance report; JSON, HTML, exit code
  vibeui studio                     local canvas for nudging values

Options
  --design <path>      design document        (default design.json)
  --package <path>     package directory      (default package)
  --tolerance <pct>    verify pixel tolerance (default 2)
  --token <token>      Figma token, or set FIGMA_TOKEN

A token is generated at figma.com > Settings > Security > personal access
tokens. REST reads work on any seat, unlike the MCP, which requires edit
access even to read.
`

async function main() {
  switch (cmd) {
    case 'init': {
      const cfg = { design: 'design.json', package: 'package', viewports: { expanded: 1440, medium: 900, compact: 480 }, tolerance: 2 }
      writeFileSync(CONFIG, JSON.stringify(cfg, null, 2))
      mkdirSync('.vibeui', { recursive: true })
      copyFileSync(join(ROOT, 'compiler/SKILL.template.md'), '.vibeui/SKILL.md')
      const note = `# Implementing designs in this repo

Designs are compiled to a contract package by \`vibeui compile\`.
Read \`.vibeui/SKILL.md\` before implementing one.

After implementing, prove it:

    vibeui verify http://localhost:3000

Non-zero exit means the implementation does not match the contract. The
report names the failing field, so fix that field rather than guessing.
`
      if (!existsSync('AGENTS.md')) writeFileSync('AGENTS.md', note)
      console.log(`wrote ${CONFIG}, .vibeui/SKILL.md${existsSync('AGENTS.md') ? ', AGENTS.md' : ''}`)
      break
    }

    case 'import': {
      const url = positional[0]
      const token = flag('token', process.env.FIGMA_TOKEN)
      if (!url) throw new Error('usage: vibeui import <figma-url | file.pen | file.fig>')

      // A local .pen or .fig goes through OpenPencil — no token, no rate limit,
      // no seat gate, and OpenPencil documents arrive with real flex layout.
      if (/\.(pen|fig)$/i.test(url)) {
        const { importFromOpenPencil, isOpenPencilFile } = await import(join(ROOT, 'importer/openpencil.mjs'))
        if (!isOpenPencilFile(url)) throw new Error(`no such file: ${url}`)
        const out = flag('design', readConfig().design || 'design.json')
        const { doc, stats } = await importFromOpenPencil({ file: url, nodeId: flag('node'), bin: flag('bin', 'openpencil') })
        writeFileSync(out, JSON.stringify(doc, null, 2))
        console.log(`imported "${doc.meta.name}" from ${url} -> ${out}`)
        console.log(`  ${stats.autoLayout} auto-layout frame(s) mapped directly`)
        console.log(`  ${stats.geometry} frame(s) had no auto-layout — structure inferred from geometry`)
        console.log(`  ${stats.text} text, ${stats.image} image, ${stats.box} box`)
        if (stats.dropped?.length) {
          console.log(`\n  ${stats.dropped.length} node(s) LOST during conversion:`)
          stats.dropped.slice(0, 10).forEach((d) => console.log(`    - ${d}`))
        }
        console.log(`\n  Images are not embedded on this path yet — export them with:`)
        console.log(`    openpencil export ${url} --format png`)
        break
      }

      if (!token) throw new Error('no Figma token — pass --token or set FIGMA_TOKEN\n  figma.com > Settings > Security > personal access tokens')
      const { importFromFigma } = await import(join(ROOT, 'importer/figma-rest.mjs'))
      const out = flag('design', readConfig().design || 'design.json')
      const { doc, stats } = await importFromFigma({ url, token })
      writeFileSync(out, JSON.stringify(doc, null, 2))
      console.log(`imported "${doc.meta.name}" -> ${out}`)
      console.log(`  ${stats.autoLayout} auto-layout frame(s) mapped directly`)
      console.log(`  ${stats.geometry} frame(s) had no auto-layout — structure inferred from geometry`)
      console.log(`  ${stats.text} text, ${stats.image} image, ${stats.box} box`)
      console.log(`  ${stats.inlined}/${stats.image} image(s) rendered and inlined${stats.failedImages ? `, ${stats.failedImages} failed` : ''}`)
      if (stats.dropped?.length) {
        console.log(`\n  ${stats.dropped.length} node(s) LOST during conversion — the design is incomplete:`)
        stats.dropped.slice(0, 12).forEach((d) => console.log(`    - ${d}`))
        if (stats.dropped.length > 12) console.log(`    … and ${stats.dropped.length - 12} more`)
        console.log(`  Do not compile this until they are recovered.`)
      }
      if (stats.geometry) console.log(`\n  Inferred structure is a reading of the layout, not a fact.\n  Check it in \`vibeui studio\` before compiling.`)
      break
    }

    case 'responsive':
      await run('responsive/infer.mjs', [flag('design', readConfig().design || 'design.json'), ...(flag('defaults') ? ['--apply'] : [])])
      break

    case 'compile':
      await run('compiler/compile.mjs', [flag('design', readConfig().design || 'design.json')])
      break

    case 'verify': {
      const target = positional[0]
      if (!target) throw new Error('usage: vibeui verify <url|path-to-index.html>')
      await run('verifier/verify.mjs', ['--candidate', target,
        '--package', flag('package', readConfig().package || 'package'),
        '--tolerance', String(flag('tolerance', readConfig().tolerance ?? 2))])
      break
    }

    case 'studio':
      spawn('npx', ['vite', '--config', join(ROOT, 'vite.config.mjs')], { stdio: 'inherit' })
      break

    case 'help': case '--help': case '-h': case undefined:
      console.log(HELP)
      break

    default:
      console.error(`unknown command: ${cmd}`)
      console.log(HELP)
      process.exit(1)
  }
}

main().catch((e) => { console.error(`\n  ${e.message}\n`); process.exit(e.code || 1) })
