import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { execFileSync } from 'node:child_process'

const root = fileURLToPath(new URL('../', import.meta.url))
const copy = mkdtempSync(join(tmpdir(), 'monity-docs-'))
const outputs = ['README.md', 'docs/README.md', 'docs/html/index.html']
const read = (base, file) => readFileSync(join(base,file), 'utf8').replaceAll('\r\n','\n')

function checkLinks(file) {
  const source = read(copy,file)
  const html = file.endsWith('.html')
  const pattern = html ? /\bhref="([^"]+)"/g : /\]\(([^)]+)\)/g
  for (const [,href] of source.matchAll(pattern)) {
    if (/^https?:\/\//.test(href)) continue
    const [path,anchor] = href.split('#')
    const target = path ? resolve(copy,dirname(file),path) : join(copy,file)
    if (!existsSync(target)) throw Error(file + ' · Enlace roto: ' + href)
    if (!anchor) continue
    const content = readFileSync(target,'utf8')
    const ids = target.endsWith('.html')
      ? [...content.matchAll(/\bid="([^"]+)"/g)].map(match => match[1])
      : [...content.matchAll(/^#{1,6} (.+)$/gm)].map(match => match[1].toLowerCase()
        .replace(/[^\p{L}\p{N} _-]/gu,'').replaceAll(' ','-'))
    if (!ids.includes(anchor)) throw Error(file + ' · Ancla inexistente: ' + href)
  }
}

try {
  // Copia solo los archivos necesarios para generar y resolver enlaces locales.
  const inputs = ['app','components','docs','lib','insforge/migrations','tests','public',
    'AGENTS.md','README.md','.env.example','package.json','postcss.config.mjs','proxy.ts',
    'tsconfig.json','vercel.json','.github/workflows/documentation.yml']
  for (const file of inputs) cpSync(join(root,file),join(copy,file),{recursive:true})
  for (const script of ['docs/schema.mjs','docs/generate.mjs']) {
    execFileSync(process.execPath,[script],{cwd:copy,stdio:'inherit'})
  }
  const stale = outputs.filter(file => read(root,file) !== read(copy,file))
  if (stale.length) throw Error('Documentación desactualizada: ' + stale.join(', ') +
    '. Ejecuta node docs/schema.mjs y node docs/generate.mjs.')
  for (const file of outputs) checkLinks(file)
  const scripts = JSON.parse(read(copy,'package.json')).scripts
  for (const [,name] of read(copy,'docs/commands.md').matchAll(/^pnpm (?:run )?(\w+)$/gm)) {
    if (name !== 'install' && !scripts[name]) throw Error('Comando inexistente: pnpm ' + name)
  }
  console.log('README, comandos, esquema, guía HTML y enlaces locales verificados.')
} finally {
  rmSync(copy,{recursive:true,force:true})
}
