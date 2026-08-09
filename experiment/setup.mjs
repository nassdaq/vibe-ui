// Creates an isolated run directory containing ONLY the package.
// No repo source, no renderer, no seed, no verifier — so a one-shot run
// cannot see the answer it is supposed to reproduce.
//
//   node experiment/setup.mjs oneshot-01           package only
//   node experiment/setup.mjs loop-01 --with-verifier   closed-loop mode

import { mkdirSync, rmSync, existsSync, cpSync, writeFileSync, readFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'

const id = process.argv[2]
const withVerifier = process.argv.includes('--with-verifier')
const noReference = process.argv.includes('--no-reference')
if (!id) { console.error('usage: node experiment/setup.mjs <run-id> [--with-verifier]'); process.exit(1) }
if (!existsSync('package.zip')) { console.error('no package.zip — run `npm run compile` first'); process.exit(1) }

const dir = `runs/${id}`
rmSync(dir, { recursive: true, force: true })
mkdirSync(dir, { recursive: true })
execFileSync('unzip', ['-q', 'package.zip', '-d', dir])

if (withVerifier) {
  mkdirSync(`${dir}/verifier`, { recursive: true })
  cpSync('verifier/verify.mjs', `${dir}/verifier/verify.mjs`)
}

// Strip the ground-truth renders. Tests whether the JSON alone carries the
// design, or whether consumers have been measuring values off the pictures.
if (noReference) {
  rmSync(`${dir}/package/reference`, { recursive: true, force: true })
  const m = JSON.parse(readFileSync(`${dir}/package/manifest.json`, 'utf8'))
  delete m.reference
  m.note = 'reference renders intentionally omitted from this package'
  writeFileSync(`${dir}/package/manifest.json`, JSON.stringify(m, null, 2))
}

writeFileSync(`${dir}/BRIEF.md`, `# Task

Implement the landing page described by \`package/\` as a single
self-contained \`index.html\` in this directory.

Read \`package/SKILL.md\` first.

Rules:
- Everything you need is inside \`package/\`. Do not read files outside this
  directory. Do not go looking for the source project, a renderer, or a design tool.
- Reproduce exactly. Do not improve, normalize, round, re-centre, or add anything.
- Output exactly one file: \`index.html\` in this directory. Inline the CSS.
${withVerifier
    ? '- You may run `node verifier/verify.mjs --candidate index.html` to check yourself.\n'
    : '- There is no verifier here. Work from the package alone.\n'}
${noReference
    ? '- This package contains NO reference renders. There is no picture of the\n  answer. Everything must come from the JSON.\n'
    : ''}
Done means the page matches the package specification at 1440, 900 and 480.
`)

writeFileSync(`${dir}/RUN.json`, JSON.stringify({
  id, mode: withVerifier ? 'closed-loop' : 'one-shot',
  packageSpec: JSON.parse(execFileSync('cat', [`${dir}/package/manifest.json`], { encoding: 'utf8' })).spec,
}, null, 2))

console.log(`${dir}  (${withVerifier ? 'closed-loop' : 'one-shot'})`)
console.log(execFileSync('find', [dir, '-maxdepth', '2'], { encoding: 'utf8' }).trim())
