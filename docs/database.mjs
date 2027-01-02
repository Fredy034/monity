// El diagrama usa los atributos y relaciones del bloque Mermaid de README.md.
const groups = [
  ['user_profiles', 'auth_users', 'finance_reminder_settings'],
  ['accounts', 'transactions', 'categories'],
  ['recurring_expense_amounts', 'recurring_expenses', 'budgets'],
  ['ai_insight_usage', 'recurring_expense_occurrences', 'finance_reminder_dismissals'],
  ['exchange_rates', 'user_acceptances', 'investments']
]
const migrations = {
  auth_users: '001_auth', user_profiles: '001_auth',
  accounts: '002_finance', categories: '002_finance', budgets: '007_finance_multi_currency_transfers',
  transactions: '007_finance_multi_currency_transfers',
  recurring_expenses: '003_recurring_expenses', recurring_expense_amounts: '003_recurring_expenses',
  recurring_expense_occurrences: '003_recurring_expenses', exchange_rates: '005_recurring_expenses_timezone_currency',
  ai_insight_usage: '006_security_remediations', user_acceptances: '011_privacy', investments: '013_investments', finance_reminder_settings: '007_finance_multi_currency_transfers',
  finance_reminder_dismissals: '007_finance_multi_currency_transfers'
}
const cardinality = { '||': '1', 'o|': '0–1', 'o{': '0–N' }
const width = 370
const rowHeight = 25
const label = name => name === 'auth_users' ? 'auth.users' : name

export function database(lines, inline, escape) {
  const tables = new Map()
  const edges = []
  let current
  for (const raw of lines) {
    const line = raw.trim()
    if (line.endsWith(' {')) {
      current = []
      tables.set(line.slice(0,-2), current)
    } else if (line === '}') {
      current = null
    } else if (current) {
      const [,type,key,keys] = line.match(/^(\S+) (\w+)(?: (PK, FK|PK|FK))?/)
      current.push({ type: type.replace('_',','), key, keys, nullable: line.includes('NULL') })
    } else {
      const [,from,left,right,to,key] = line.match(/^(\w+) (\|\||o\|)--(o\||o\{) (\w+) : (\w+)$/)
      edges.push({from,left,right,to,key})
    }
  }
  const positions = new Map()
  let y = 24
  for (const group of groups) {
    let max = 0
    for (const [index,name] of group.entries()) {
      const height = 44 + tables.get(name).length * rowHeight
      positions.set(name, { x: 85 + index * 490, y, height, index })
      max = Math.max(max, height)
    }
    y += max + 88
  }
  if (positions.size !== tables.size) throw Error('Revisar distribución de tablas')
  const nodes = [...tables].map(([name,fields]) => {
    const {x,y,height} = positions.get(name)
    const link = inline('[Abrir migración](../insforge/migrations/'+migrations[name]+'.sql)')
    const rows = fields.map(({type,key,keys,nullable},index) => {
      const top = 40 + index * rowHeight
      const target = edges.find(edge => edge.to === name && edge.key === key)
      if (!!target !== !!keys?.includes('FK')) throw Error(name + '.' + key)
      const description = target ? key + ' → ' + label(target.from) + '.id' : key
      return '<g class="field" data-column="'+key+'" role="button" tabindex="0" aria-pressed="false" aria-label="'+label(name)+'.'+description+'" transform="translate(0 '+top+')"><title>'+description+'</title>'+
        '<rect class="row" x="2" width="366" height="25"/>'+
        '<path d="M1 0 H369" stroke="#e4ecef"/>'+
        '<text x="10" y="17" class="key">'+(keys || '')+'</text>'+
        '<text x="68" y="17">'+key+'</text>'+
        '<text x="358" y="17" class="type">'+type+(nullable ? ' ?' : '')+'</text></g>'
    })
    return '<g class="node" data-key="'+name+'" data-link="'+escape(link)+'" aria-pressed="false" aria-label="'+label(name)+'" transform="translate('+x+' '+y+')">'+
      '<rect width="'+width+'" height="'+height+'" rx="9"/><g class="heading" role="button" tabindex="0" aria-label="'+label(name)+'"><rect class="row" x="2" y="2" width="366" height="38" rx="7"/><text class="table-title" x="12" y="26">'+label(name)+'</text></g>'+rows.join('')+'</g>'
  })
  const paths = edges.map(({from,left,right,to,key},i) => {
    const source = positions.get(from)
    const target = positions.get(to)
    const row = tables.get(to).findIndex(field => field.key === key)
    const targetY = target.y + 53 + row * rowHeight
    const pk = tables.get(from).findIndex(field => field.key === 'id' && field.keys?.includes('PK'))
    if (pk < 0 || row < 0) throw Error('Extremo inválido: '+to+'.'+key)
    const sourceY = source.y + 53 + pk * rowHeight
    const rightSide = target.index < source.index || target.index === source.index && i%2 === 0
    const end = target.x + (rightSide ? width : 0)
    const sameColumn = source.index === target.index
    const start = source.x + (rightSide === sameColumn ? width : 0)
    const lane = end + (rightSide ? 1 : -1) * (16 + (i%7)*12)
    // Cruza las columnas por el espacio libre entre filas de tablas.
    const bridge = source.y === 24 ? 8 : source.y - 12 - i%5*12
    const path = Math.abs(source.index-target.index) <= 1
      ? 'M'+start+','+sourceY+' H'+lane+' V'+targetY+' H'+end
      : 'M'+start+','+sourceY+' H'+(start+(rightSide ? -1 : 1)*22)+' V'+bridge+' H'+lane+' V'+targetY+' H'+end
    const description = label(to)+'.'+key+' → '+label(from)+'.id · '+cardinality[left]+' por fila de '+label(to)+' · '+cardinality[right]+' en sentido inverso'
    return '<g data-from="'+from+'" data-to="'+to+'" data-field="'+key+'" data-relation="'+escape(description)+'"><title>'+escape(description)+'</title><path d="'+path+'"/><circle class="pk" cx="'+start+'" cy="'+sourceY+'" r="4"/><circle cx="'+end+'" cy="'+targetY+'" r="4"/></g>'
  })
  const options = [...tables.keys()].map(name => '<option value="'+name+'">'+label(name)+'</option>').join('')
  return '<figure class="network database"><figcaption>Selecciona una columna para seguir su relación. ○ PK · clave primaria &nbsp; ● FK · clave foránea &nbsp; ? · admite NULL</figcaption>'+
    '<div class="tools"><select aria-label="Ir a una tabla"><option value="">Ir a una tabla</option>'+options+'</select><button data-zoom="1.25" aria-label="Ampliar">+</button><button data-zoom="0.8" aria-label="Reducir">−</button><button data-reset>Restablecer</button></div>'+
    '<div class="canvas"><svg viewBox="0 0 1520 '+(y-64)+'" aria-label="Tablas y columnas de Monity">'+paths.join('')+nodes.join('')+'</svg></div><div class="inspector" aria-live="polite"></div></figure>'
}
