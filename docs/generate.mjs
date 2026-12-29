import { diagram } from './diagrams.mjs'
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = dirname(fileURLToPath(import.meta.url))
const commands = readFileSync(resolve(root, 'commands.md'), 'utf8').replaceAll('\r', '')
const snippets = new Map([...commands.matchAll(/^## (\w+)\n\n(```bash\n[\s\S]*?\n```)/gm)]
  .map(([,name,block]) => [name,block]))
function syncCommands(path) {
  const source = readFileSync(path, 'utf8')
  const newline = source.includes('\r\n') ? '\r\n' : '\n'
  const used = new Set()
  const updated = source.replace(/<!-- commands:(\w+) -->[\s\S]*?<!-- \/commands:\1 -->/g, (_,name) => {
    if (!snippets.has(name) || used.has(name)) throw Error('Bloque de comandos inválido: ' + name)
    used.add(name)
    return ['<!-- commands:'+name+' -->', snippets.get(name).replaceAll('\n',newline),
      '<!-- /commands:'+name+' -->'].join(newline)
  })
  if (used.size !== snippets.size || !used.size) throw Error('Faltan bloques de comandos en ' + path)
  if (source !== updated) writeFileSync(path, updated)
  return updated.replaceAll('\r','').replace(/^<!-- \/?commands:\w+ -->\n/gm, '')
}
syncCommands(resolve(root, '../README.md'))
const markdown = syncCommands(resolve(root, 'README.md'))
const normalize = text => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
const slug = text => normalize(text).replace(/[^a-z0-9]+/g, '-').replace(/-$/, '')
const escape = text => text.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const topics = [...markdown.matchAll(/^## (.+)$/gm)].map(match => match[1])
const headings = [...markdown.matchAll(/^#{2,3} (.+)$/gm)].map(match => match[1])
const ids = new Set(headings.map(slug))
if (ids.size !== headings.length) throw Error('Títulos repetidos')
let links = 0
function inline(text) {
  return escape(text).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, (_, label, target) => {
      const anchor = target.startsWith('#')
      if (anchor) target = '#' + slug(target.slice(1))
      const valid = anchor ? ids.has(target.slice(1)) :
        target === 'html/index.html' || existsSync(resolve(root, target))
      if (!valid) throw Error('Enlace roto: ' + target)
      links++
      const href = anchor ? target : '../' + target
      return '<a href="' + href + '">' + label + '</a>'
    })
}

function render(block, topic) {
  const lines = block.split('\n')
  if (block.startsWith('# ')) return '<h1>' + escape(block.slice(2)) + '</h1>'
  if (block.startsWith('### ')) return '<details open id="' + slug(block.slice(4)) + '"><summary>' + escape(block.slice(4)) + '</summary>'
  if (block.startsWith('```mermaid')) return diagram(lines.slice(1,-1), topic, inline, escape)
  if (block.startsWith('```bash')) return '<pre>' + escape(lines.slice(1,-1).join('\n')) + '</pre>'
  if (/^(?:- |\d+\. )/.test(block)) {
    const tag = block.startsWith('- ') ? 'ul' : 'ol'
    return '<' + tag + '>' + lines.map(line => '<li>' + inline(line.replace(/^(?:- |\d+\. )/,'')) + '</li>').join('\n') + '</' + tag + '>'
  }
  return '<p>' + inline(block) + '</p>'
}

const parts = markdown.trim().split(/^## /m)
const intro = parts.shift().trim().split('\n\n').map(render).join('\n')
const content = parts.map(part => {
  const [title, ...blocks] = part.trim().split('\n\n')
  let body = ''
  let expanded = false
  let current
  for (const block of blocks) {
    if (block.startsWith('### ')) {
      if (expanded) body += '</details>'
      expanded = true
      current = slug(block.slice(4))
    }
    body += render(block, expanded ? current : slug(title)) + '\n'
  }
  if (expanded) body += '</details>'
  if (title === 'Índice') return '<section id="indice"><h2>Recorridos</h2>' + body + '</section>'
  return '<section id="' + slug(title) + '"><h2>' + escape(title) + '</h2>' + body + '</section>'
}).join('\n')
const nav = topics.filter(title => title !== 'Índice').map(title =>
  '<a href="#' + slug(title) + '">' + escape(title) + '</a>').join('\n')

const html = `<!doctype html>
<html lang="es">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Monity · Guía del propietario</title>
<style>
*{box-sizing:border-box}
body{margin:auto;max-width:1160px;background:#f6f8f7;color:#142c37;font:17px/1.65 system-ui,sans-serif;display:grid;grid-template-columns:245px minmax(0,1fr);gap:5vw;padding:3rem 4vw;overflow-wrap:anywhere}
a{color:#00665d;text-underline-offset:3px}
a:hover{color:#a04624}
aside{position:sticky;top:1rem;align-self:start;max-height:94vh;overflow:auto;font-size:15px}
nav a{display:block;text-decoration:none;padding:.36rem 0}
nav a:hover{text-decoration:underline}
input{font:inherit;width:100%;padding:.7rem;border:1px solid #8ca7a5;border-radius:8px;background:white}
h1,h2,summary{line-height:1.22;letter-spacing:-.025em}
h1{font-size:clamp(2rem,5vw,3.6rem);margin:0;color:#113b40}
h2{font-size:2rem;margin:0 0 1rem}
section{border-top:1px solid #b8ceca;padding:2rem 0;scroll-margin-top:1rem}
header p{font-size:1.18rem}
header a{display:inline-block;margin:0 1rem 1rem 0;font-weight:600}
summary{cursor:pointer;font-size:1.35rem;font-weight:650;padding:.8rem 0;color:#17544f}
details{border-bottom:1px solid #d8e3df}
li{margin:.6rem 0}
ol{counter-reset:step;list-style:none;padding:0}
ol li{counter-increment:step;position:relative;padding:0 0 1rem 3.6rem}
ol li:before{content:counter(step);position:absolute;left:0;top:0;border-radius:50%;width:2.3rem;line-height:2.3rem;text-align:center;background:#12594f;color:white;font-weight:bold}
ol li:not(:last-child):after{content:'';position:absolute;left:1.1rem;top:2.5rem;bottom:-.5rem;border-left:2px solid #83b7a9}
figure,pre{margin:1.5rem 0;padding:1rem;background:#15353d;color:white;border-radius:14px;font-size:15px}
figcaption{font-weight:600;color:#b4e8d6}
.network{background:white;color:#18384a;border:1px solid #cbdadf;padding:0;overflow:hidden}
.network figcaption{color:#294d60;padding:1rem 1rem 0}
.tools{display:flex;gap:.45rem;padding:.65rem 1rem}
.tools button{background:white;color:#134c58;border:1px solid #b5c9d2;border-radius:6px;font:inherit;padding:.35rem .8rem;cursor:pointer}
.tools button:hover{background:#e4f4ef}
.canvas{overflow:auto;background:radial-gradient(#ccdbdf 1px,transparent 1px) 0 0/18px 18px,#f7fafb}
.canvas svg{display:block;width:100%;min-width:720px}
.canvas g{transition:opacity .18s}
.canvas g[data-from] path{stroke:#46788b;stroke-width:1.8;fill:none}
.canvas text{text-anchor:middle;font:14px system-ui;fill:#23495c;paint-order:stroke;stroke:#f7fafb;stroke-width:6px;stroke-linejoin:round}
.canvas .node{cursor:pointer;outline:none}
.node rect{fill:white;stroke:#65889b;stroke-width:1.6}
.node text{stroke:none;font-weight:600}
.node:hover rect,.node:focus-visible rect,.node[aria-pressed=true] rect{stroke:#008775;stroke-width:3;fill:#d9f7ed}
.canvas g.dim{opacity:.13}
.canvas g.active path{stroke:#008775;stroke-width:3}
.inspector:not(:empty){padding:1rem;border-top:1px solid #cbdadf}
.inspector a{float:right}
.inspector ul{padding-left:1.2rem;margin-bottom:0}
.database .canvas{max-height:72vh}
.database .tools{flex-wrap:wrap}
.database select{font:inherit;max-width:100%;padding:.45rem;border:1px solid #b5c9d2;border-radius:6px;color:#134c58;background:white}
.database .canvas svg{min-width:1520px}
.database .node text{text-anchor:start;font-size:13px;font-weight:400}
.database .node .table-title{font-size:17px;font-weight:650}
.database .node .key{font-size:12px;font-weight:700;fill:#127069}
.database .node .type{text-anchor:end;fill:#496779;font-size:12px}
.database circle{fill:#168577}
.database circle.pk{fill:white;stroke:#168577;stroke-width:2}
.database .node .row{fill:transparent;stroke:none}
.database .node .heading .row{fill:#edf4f7}
.database .node:hover>rect,.database .node[aria-pressed=true]>rect{fill:white;stroke-width:2}
.database .node .field:hover .row,.database .node .field:focus-visible .row,.database .node .heading:focus-visible .row{fill:#dceef6}
.database .node .field.related .row{fill:#d7f4ec}
.database .node .field[aria-pressed=true] .row{fill:#a4e5d3}
.database .node .field.related text{font-weight:650}
.database .node .field,.database .node .heading{outline:none}
.database .canvas g[data-from].active path{stroke-width:3.5;paint-order:stroke}
.database .canvas g[data-from]{opacity:.58}
.database .canvas g[data-from].dim{opacity:.07}
.database .canvas g[data-from].active{opacity:1}
.database .node[aria-pressed=true] .field[data-column] .key{fill:#00564e}
@media(max-width:760px){.canvas svg{min-width:780px}}
pre{white-space:pre-wrap}
@media(max-width:820px){
body{display:block;padding:1rem}
aside{position:static;max-height:none;margin-bottom:1rem}
nav{columns:2}
h2{font-size:1.65rem}
}
</style>
<aside>
<label for="query">Buscar en la guía</label>
<input type="search" id="query" placeholder="Saldo, Google, cron…">
<p id="status" role="status"></p>
<details open><summary>Índice</summary><nav>${nav}</nav></details>
</aside>
<main>
<header>${intro}
<a href="#arquitectura">Partes y comunicación ↓</a>
<a href="#donde-intervenir">Dónde intervenir ↓</a>
</header>
${content}
</main>
<script>
const query = document.querySelector('#query')
const sections = [...document.querySelectorAll('section')]
const status = document.querySelector('#status')
const normalize = ${normalize.toString()}
for (const figure of document.querySelectorAll('.network')) {
  const svg = figure.querySelector('svg')
  const nodes = [...svg.querySelectorAll('.node')]
  const edges = [...svg.querySelectorAll('[data-from]')]
  const inspector = figure.querySelector('.inspector')
  const picker = figure.querySelector('select')
  if (picker) picker.onchange = () => {
    const node = nodes.find(element => element.dataset.key === picker.value)
    select(node)
    if (!node) return
    const canvas = svg.parentElement
    const bounds = node.getBoundingClientRect()
    const viewport = canvas.getBoundingClientRect()
    canvas.scrollLeft += bounds.left - viewport.left - Math.max(0,(viewport.width - bounds.width)/2)
    canvas.scrollTop += bounds.top - viewport.top - 12
  }
  function select(node, column) {
    const key = node?.dataset.key
    if (picker) picker.value = key || ''
    const related = edges.filter(edge => {
      const {from,to,field} = edge.dataset
      return (from === key && (!column || column === 'id')) ||
        (to === key && (!column || field === column))
    })
    const neighbors = new Set(related.flatMap(edge => [edge.dataset.from,edge.dataset.to]))
    for (const element of nodes) {
      const table = element.dataset.key
      element.setAttribute('aria-pressed', String(element === node && !column))
      element.classList.toggle('dim', !!node && element !== node && !neighbors.has(table))
      for (const field of element.querySelectorAll('.field')) {
        const name = field.dataset.column
        field.setAttribute('aria-pressed', String(element === node && name === column))
        field.classList.toggle('related', related.some(edge =>
          (edge.dataset.from === table && name === 'id') ||
          (edge.dataset.to === table && edge.dataset.field === name)))
      }
    }
    for (const edge of edges) {
      edge.classList.toggle('dim', !!node && !related.includes(edge))
      edge.classList.toggle('active', related.includes(edge))
    }
    inspector.replaceChildren()
    if (!node) return
    inspector.innerHTML = node.dataset.link
    const title = document.createElement('strong')
    title.textContent = node.getAttribute('aria-label') + (column ? '.' + column : '')
    const list = document.createElement('ul')
    for (const edge of related) {
      const row = document.createElement('li')
      row.textContent = edge.dataset.relation
      list.append(row)
    }
    inspector.append(title)
    if (related.length) inspector.append(list)
    else if (column) inspector.append(' · Sin relaciones de clave foránea')
  }
  for (const node of nodes) {
    node.onclick = event => {
      const field = event?.target.closest('.field')
      const selected = (field || node).getAttribute('aria-pressed') === 'true'
      select(selected ? null : node, field?.dataset.column)
    }
    node.onkeydown = event => {
      if (['Enter',' '].includes(event.key)) {
        event.preventDefault()
        node.onclick(event)
      }
      if (event.key === 'Escape') select(null)
    }
  }
  for (const button of figure.querySelectorAll('[data-zoom]')) {
    button.onclick = () => {
      const width = Math.min(3000,Math.max(450,svg.clientWidth * Number(button.dataset.zoom)))
      svg.style.minWidth = '0'
      svg.style.width = width + 'px'
    }
  }
  figure.querySelector('[data-reset]').onclick = () => {
    select(null)
    svg.removeAttribute('style')
    svg.parentElement.scrollLeft = 0
    svg.parentElement.scrollTop = 0
  }
}
query.addEventListener('input', () => {
  const term = normalize(query.value.trim())
  let count = 0
  for (const section of sections) {
    section.hidden = !normalize(section.textContent).includes(term)
    if (!section.hidden) count++
    for (const detail of section.querySelectorAll('details')) {
      detail.open = !term || normalize(detail.textContent).includes(term)
    }
  }
  status.textContent = term ? count + ' temas encontrados' : ''
})
document.addEventListener('click', event => {
  if (event.target.closest('a[href^="#"]')) {
    query.value = ''
    query.dispatchEvent(new Event('input'))
  }
})
</script>
</html>
`
mkdirSync(resolve(root,'html'), {recursive:true})
writeFileSync(resolve(root,'html/index.html'), html)
console.log(ids.size + ' títulos, ' + links + ' enlaces comprobados')
