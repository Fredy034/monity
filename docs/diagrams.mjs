import { database } from './database.mjs'
// Coordenadas de los centros y enlaces al código. Las relaciones vienen del Markdown.
const api = name => 'app/api/' + name + '/route.ts'
const sql = name => 'insforge/migrations/' + name + '.sql'
const finance = sql('002_finance')
const recurring = sql('003_recurring_expenses')
const transfers = sql('007_finance_multi_currency_transfers')
const run = api('internal/recurring-expenses/run')
const dashboard = api('dashboard')
const transactions = api('transactions')
const client = 'lib/insforge/client.ts'
const start = api('auth/oauth/google/start')
const callback = api('auth/oauth/google/callback')

const layouts = {
  arquitectura: {
    N: [110, 145, 'app/layout.tsx'],
    V: [390, 230, client],
    S: [670, 145, client],
    G: [670, 350, start],
    F: [390, 410, 'lib/finance/recurring.ts'],
    O: [110, 350, api('insights')],
    C: [390, 58, 'vercel.json']
  },
  'google-paso-a-paso': {
    A: [110, 78, 'components/auth/credentials-form.tsx'],
    B: [390, 78, start],
    C: [670, 78, client],
    D: [390, 230, callback],
    E: [390, 380, 'lib/insforge/session.ts'],
    F: [670, 380, 'app/dashboard/page.tsx']
  },
  'transaccion-paso-a-paso': {
    A: [110, 70, 'components/finance/transactions-manager.tsx'],
    B: [390, 70, transactions],
    C: [670, 70, finance],
    D: [390, 230, api('accounts')],
    E: [110, 230, 'lib/finance/validation.ts'],
    F: [670, 230, dashboard]
  },
  'cobro-paso-a-paso': {
    A: [110, 70, 'vercel.json'],
    B: [390, 70, run],
    C: [390, 220, transfers],
    D: [110, 220, dashboard],
    E: [670, 220, recurring],
    F: [670, 375, transfers],
    G: [390, 375, transfers]
  },
}

export function diagram(lines, topic, inline, escape) {
  const kind = lines.shift()
  if (kind === 'erDiagram') return database(lines, inline, escape)
  const layout = layouts[topic]
  const names = new Map([...lines.join('\n').matchAll(/(\w+)\[([^\]]+)\]/g)].map(m => [m[1], m[2]]))
  const name = key => names.get(key)
  const height = Math.max(...Object.values(layout).map(node => node[1])) + 55
  const edges = lines.map(line => {
    const match = line.match(/^(\w+)(?:\[.+?\])? -->\|(.+?)\| (\w+)(?:\[.+?\])?$/)
    if (!match) throw Error('Relación inválida: ' + line)
    const from = match[1]
    const to = match[3]
    const label = match[2]
    const relation = name(from) + ' → ' + name(to) + ' · ' + label
    const [x,y] = layout[from]
    const [u,v] = layout[to]
    const reverse = lines.some(other => other.startsWith(to + '[') && other.endsWith('| ' + from)) ||
      lines.some(other => other.startsWith(to + '[') && other.includes('| ' + from + '['))
    const offset = reverse ? 13 : 0
    const dx = u-x
    const dy = v-y
    const scale = Math.min(96/Math.abs(dx), 30/Math.abs(dy))
    let a = x + dx*scale
    let b = y + dy*scale
    let c = u - dx*scale
    let d = v - dy*scale
    const length = Math.hypot(dx,dy)
    a -= offset*dy/length
    c -= offset*dy/length
    b += offset*dx/length
    d += offset*dx/length
    let path = 'M'+a+','+b+' L'+c+','+d
    let lx = (a+c)/2
    let ly = (b+d)/2
    if (topic === 'arquitectura' && reverse) {
      const upper = from === 'N' || from === 'V' && to === 'S'
      const left = from === 'N' || to === 'N'
      const side = left ? 1 : -1
      const outside = left ? 206 : 574
      const inside = 390 - side*96
      const startY = upper ? 135 : 165
      const endY = upper ? 215 : 245
      const bend = upper ? 250 : 270
      const middle = left ? bend : 780-bend
      path = from === 'V'
        ? 'M'+inside+','+endY+' H'+middle+' V'+startY+' H'+outside
        : 'M'+outside+','+startY+' H'+middle+' V'+endY+' H'+inside
      lx = left ? 158 : 622
      ly = upper ? 97 : 197
    }
    const labelY = topic === 'arquitectura' && reverse ? ly : ly+(reverse ? Math.sign(dx || dy)*18 : -10)
    const text = '<text x="'+lx+'" y="'+labelY+'">'+escape(label)+'</text>'
    return '<g data-from="'+from+'" data-to="'+to+'" data-relation="'+escape(relation)+'"><title>'+escape(relation)+'</title><path d="'+path+'" '+('marker-end="url(#arrow-'+topic+')"')+'/>'+text+'</g>'
  })
  const nodes = Object.entries(layout).map(([key,[x,y,file]]) => {
    const title = name(key)
    const words = title.length > 22 ? title.replace('recurring_expense_', 'recurring_expense_ ').split(' ') : [title]
    const text = words.map((word,i) => '<text x="0" y="'+(5+18*i-9*(words.length-1))+'">'+escape(word)+'</text>').join('')
    const link = inline('[Abrir código](../'+file+')')
    return '<g class="node" role="button" tabindex="0" aria-pressed="false" aria-label="'+escape(title)+'" data-key="'+key+'" data-link="'+escape(link)+'" transform="translate('+x+' '+y+')"><rect x="-96" y="-30" width="192" height="60" rx="10"/>'+text+'</g>'
  })
  return '<figure class="network"><figcaption>Selecciona un componente para ver sus conexiones</figcaption>'+
    '<div class="tools"><button data-zoom="1.25" aria-label="Ampliar">+</button><button data-zoom="0.8" aria-label="Reducir">−</button><button data-reset>Vista completa</button></div>'+
    '<div class="canvas"><svg viewBox="0 0 780 '+height+'" aria-label="Diagrama interactivo"><defs><marker id="arrow-'+topic+'" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto"><path d="M0 0 L8 4 L0 8Z" fill="#168577"/></marker></defs>'+
    edges.join('')+nodes.join('')+'</svg></div><div class="inspector" aria-live="polite"></div></figure>'
}
