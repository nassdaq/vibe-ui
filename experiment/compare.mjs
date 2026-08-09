// Visual comparison server. The verifier answers "does it conform"; this
// answers "does it look right to a person", which is a different question and
// the only one that catches a faithful reproduction of a bad import.
//
//   node experiment/compare.mjs runs/serendale-01 [--port 4400]

import { createServer } from 'node:http'
import { readFileSync, existsSync, readdirSync } from 'node:fs'
import { extname, join, resolve } from 'node:path'

const dir = process.argv[2]
const port = +(process.argv[process.argv.indexOf('--port') + 1] || 4400)
if (!dir || !existsSync(join(dir, 'index.html'))) {
  console.error(`usage: node experiment/compare.mjs <run-dir>\n  (needs <run-dir>/index.html)`)
  process.exit(1)
}

const refDir = join(dir, 'package', 'reference')
const refs = existsSync(refDir)
  ? readdirSync(refDir).filter((f) => f.endsWith('.png'))
      .map((f) => ({ file: f, vp: f.split('-')[0], width: +f.match(/-(\d+)\.png$/)[1] }))
      .sort((a, b) => b.width - a.width)
  : []

const MIME = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.json': 'application/json',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' }

const PAGE = `<!doctype html><meta charset=utf8><title>compare</title>
<style>
 :root { --bg:#14131a; --panel:#1e1c26; --line:#332f40; --ink:#e8e6f0; --dim:#9b95ad; --accent:#6f5cff; }
 *{box-sizing:border-box} html,body{margin:0;background:var(--bg);color:var(--ink);
   font:13px/1.5 ui-monospace,SFMono-Regular,Menlo,monospace}
 header{position:sticky;top:0;z-index:10;display:flex;gap:8px;align-items:center;padding:10px 14px;
   border-bottom:1px solid var(--line);background:var(--bg);flex-wrap:wrap}
 button,label{background:var(--panel);border:1px solid var(--line);color:var(--ink);padding:5px 11px;
   border-radius:4px;cursor:pointer;font:inherit}
 button.on{background:var(--accent);border-color:var(--accent);color:#fff}
 .sp{flex:1} .dim{color:var(--dim)}
 #stage{padding:16px;display:flex;gap:16px;justify-content:center;align-items:flex-start}
 .col{display:flex;flex-direction:column;gap:6px}
 .cap{color:var(--dim);text-align:center;position:sticky;top:52px;background:var(--bg);padding:4px 0;z-index:5}
 .frame{border:1px solid var(--line);background:#fff;position:relative;overflow:hidden}
 iframe{border:0;display:block;transform-origin:top left}
 .frame img{display:block}
 .ovl img{position:absolute;top:0;left:0;pointer-events:none}
 input[type=range]{vertical-align:middle;width:180px}
</style>
<header>
  <span class="dim">viewport</span><span id=vps></span>
  <span class="dim">·</span>
  <button id=mSide class=on>side by side</button>
  <button id=mOver>overlay</button>
  <label id=opWrap style="display:none">fade <input id=op type=range min=0 max=100 value=50></label>
  <span class="sp"></span>
  <span class="dim" id=meta></span>
</header>
<div id=stage></div>
<script>
 const REFS = __REFS__
 let vp = REFS[0], mode = 'side'
 const stage = document.getElementById('stage'), vps = document.getElementById('vps')

 REFS.forEach(r => {
   const b = document.createElement('button')
   b.textContent = r.vp + ' · ' + r.width
   b.dataset.w = r.width
   b.onclick = () => { vp = r; draw() }
   vps.appendChild(b)
 })
 const paintVp = () => [...vps.children].forEach(b => b.classList.toggle('on', +b.dataset.w === vp.width))

 // Whole page in both columns, scaled to fit the window width, so the entire
 // design can be judged at once instead of through a viewport-sized porthole.
 function draw() {
   paintVp()
   const cols = mode === 'side' ? 2 : 1
   const zoom = Math.min(1, (window.innerWidth - 40 - 16 * cols) / (vp.width * cols))
   const iw = vp.width

   const shell = document.createElement('div')
   shell.style.cssText = 'display:flex;gap:16px;justify-content:center;align-items:flex-start'

   const mkFrame = (overlay) => {
     const col = document.createElement('div'); col.className = 'col'
     const cap = document.createElement('div'); cap.className = 'cap'
     cap.textContent = overlay ? 'implementation under reference — drag fade' : 'implementation'
     const fr = document.createElement('div'); fr.className = 'frame' + (overlay ? ' ovl' : '')
     fr.style.width = iw * zoom + 'px'
     const f = document.createElement('iframe')
     f.src = '/candidate/index.html'
     f.style.width = iw + 'px'
     f.style.transform = 'scale(' + zoom + ')'
     f.onload = () => {
       const h = f.contentDocument.documentElement.scrollHeight
       f.style.height = h + 'px'
       fr.style.height = h * zoom + 'px'
       document.getElementById('meta').textContent =
         vp.width + 'px · zoom ' + Math.round(zoom * 100) + '% · impl ' + h + 'px'
       if (overlay) {
         const img = document.createElement('img')
         img.src = '/ref/' + vp.file
         img.style.width = iw * zoom + 'px'
         img.style.opacity = document.getElementById('op').value / 100
         img.id = 'ov'
         fr.appendChild(img)
       }
     }
     fr.appendChild(f); col.append(cap, fr); return col
   }

   shell.appendChild(mkFrame(mode === 'overlay'))
   if (mode === 'side') {
     const col = document.createElement('div'); col.className = 'col'
     const cap = document.createElement('div'); cap.className = 'cap'; cap.textContent = 'reference render'
     const fr = document.createElement('div'); fr.className = 'frame'; fr.style.width = iw * zoom + 'px'
     const img = document.createElement('img'); img.src = '/ref/' + vp.file; img.style.width = iw * zoom + 'px'
     fr.appendChild(img); col.append(cap, fr); shell.appendChild(col)
   }
   stage.replaceChildren(shell)
 }

 mSide.onclick = () => { mode='side'; mSide.classList.add('on'); mOver.classList.remove('on'); opWrap.style.display='none'; draw() }
 mOver.onclick = () => { mode='overlay'; mOver.classList.add('on'); mSide.classList.remove('on'); opWrap.style.display=''; draw() }
 op.oninput = e => { const o = document.getElementById('ov'); if (o) o.style.opacity = e.target.value/100 }
 let t; window.onresize = () => { clearTimeout(t); t = setTimeout(draw, 150) }
 draw()
</script>`

createServer((req, res) => {
  const url = decodeURIComponent(req.url.split('?')[0])
  const send = (code, body, type) => { res.writeHead(code, { 'Content-Type': type, 'Cache-Control': 'no-store' }); res.end(body) }

  if (url === '/' || url === '/index.html')
    return send(200, PAGE.replace('__REFS__', JSON.stringify(refs)), 'text/html')

  const base = url.startsWith('/ref/') ? refDir : url.startsWith('/candidate/') ? dir : null
  if (!base) return send(404, 'not found', 'text/plain')
  const rel = url.replace(/^\/(ref|candidate)\//, '')
  const file = resolve(base, rel)
  if (!file.startsWith(resolve(base)) || !existsSync(file)) return send(404, 'not found', 'text/plain')
  send(200, readFileSync(file), MIME[extname(file)] || 'application/octet-stream')
}).listen(port, () => {
  console.log(`\n  compare  http://localhost:${port}\n`)
  console.log(`  implementation : ${dir}/index.html`)
  console.log(`  reference      : ${refs.map((r) => r.vp + '/' + r.width).join(', ') || 'none in package'}\n`)
})
