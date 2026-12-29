import { readFileSync, readdirSync, writeFileSync } from 'node:fs'

// Lee las declaraciones de las migraciones de Monity en orden, sin ejecutar SQL.
const directory = new URL('../insforge/migrations/', import.meta.url)
const tables = new Map([['auth_users', new Map([['id', { type: 'UUID', pk: true }]])]])
const types = /^(UUID|TEXT|BOOLEAN|INTEGER(?:\[\])?|TIMESTAMPTZ|DATE|(?:CHAR|NUMERIC)\([\d, ]+\))(?=\s|,|$)/i
function unsupported(file, declaration) {
  throw Error(file + ' · Declaración SQL no reconocida: ' + declaration.trim())
}
for (const file of readdirSync(directory).filter(name => name.endsWith('.sql')).sort()) {
  const sql = readFileSync(new URL(file, directory), 'utf8').replaceAll('\r', '')
  const declarations = sql.match(/\bCREATE\s+TABLE\b/gi) ?? []
  let recognized = 0
  for (const [,name,body] of sql.matchAll(/CREATE TABLE IF NOT EXISTS public\.(\w+) \(([\s\S]*?)\n\);/g)) {
    recognized++
    const fields = new Map()
    tables.set(name, fields)
    let constraint = false
    for (const raw of body.split('\n')) {
      const line = raw.trim()
      if (!line || line.startsWith('--')) continue
      if (constraint) {
        if (line === ')' || line === '),') constraint = false
        continue
      }
      if (/^CONSTRAINT \w+ CHECK \($/.test(line)) {
        constraint = true
        continue
      }
      if (/^CONSTRAINT \w+ (?:CHECK|UNIQUE) \(.+\),?$/.test(line)) continue
      const composite = line.match(/^PRIMARY KEY \((.+)\)/)
      if (composite) {
        for (const key of composite[1].split(/,\s*/)) fields.get(key).pk = true
        continue
      }
      const column = line.match(/^(\w+)\s+(.+)$/)
      const type = column?.[2].match(types)
      if (!type) unsupported(file, line)
      fields.set(column[1], field(type[1], line, file))
    }
    if (constraint) unsupported(file, name)
  }
  if (declarations.length !== recognized) unsupported(file, 'CREATE TABLE')
  let alters = 0
  for (const [,name,body] of sql.matchAll(/ALTER TABLE public\.(\w+)\s+([^;]+);/g)) {
    alters++
    const fields = tables.get(name)
    if (!fields) unsupported(file, name)
    if (/\b(?:RENAME|DROP COLUMN|ALTER COLUMN \w+ (?:TYPE|SET DATA TYPE))\b/i.test(body)) unsupported(file, body)
    if (/\bADD\s+(?!CONSTRAINT\b)/i.test(body)) {
      for (const line of body.trim().split('\n')) {
        const column = line.trim().match(/^ADD COLUMN IF NOT EXISTS (\w+) (.+)$/)
        const type = column?.[2].match(types)
        if (!type) unsupported(file, line)
        fields.set(column[1], field(type[1], line, file))
      }
    }
    for (const [,key,action] of body.matchAll(/ALTER COLUMN (\w+) (SET|DROP) NOT NULL/g)) {
      fields.get(key).nullable = action === 'DROP'
    }
    for (const [,key,target] of body.matchAll(/FOREIGN KEY \((\w+)\)\s+REFERENCES public\.(\w+)\(id\)/g)) {
      fields.get(key).fk = target
    }
  }
  if (alters !== (sql.match(/\bALTER\s+TABLE\b/gi) ?? []).length) unsupported(file, 'ALTER TABLE')
}

function field(type, line, file) {
  const ref = line.match(/REFERENCES (?:public\.(\w+)|auth\.users)\(id\)/)
  if (/\bREFERENCES\b/i.test(line) && !ref) unsupported(file, line)
  return {
    type: type.toUpperCase().replaceAll(' ', ''),
    pk: line.includes('PRIMARY KEY'),
    nullable: !line.includes('NOT NULL') && !line.includes('PRIMARY KEY'),
    fk: ref && (ref[1] || 'auth_users')
  }
}

const diagram = ['erDiagram']
const relations = []
for (const [name, fields] of tables) {
  diagram.push('  ' + name + ' {')
  for (const [key, column] of fields) {
    const keys = [column.pk && 'PK', column.fk && 'FK'].filter(Boolean).join(', ')
    const type = column.type.replace(',', '_')
    const comment = [column.type !== type && column.type, column.nullable && 'NULL'].filter(Boolean).join(' · ')
    diagram.push('    ' + type + ' ' + key + (keys ? ' ' + keys : '') + (comment ? ' "' + comment + '"' : ''))
    if (column.fk) {
      const unique = fields.size > 0 && [...fields.values()].filter(item => item.pk).length === 1 && column.pk
      const one = unique || key === 'recurring_occurrence_id'
      relations.push('  ' + column.fk + (column.nullable ? ' o|' : ' ||') + '--' + (one ? 'o|' : 'o{') + ' ' + name + ' : ' + key)
    }
  }
  diagram.push('  }')
}
diagram.push(...relations)
const path = new URL('./README.md', import.meta.url)
const source = readFileSync(path, 'utf8')
const updated = source.replace(/erDiagram\r?\n[\s\S]*?(?=\r?\n```)/, diagram.join('\n'))
if (!source.includes('erDiagram') || !updated.includes(diagram.join('\n'))) throw Error('Falta el bloque Mermaid del esquema')
if (source !== updated) writeFileSync(path, updated)
console.log(tables.size - 1 + ' tablas públicas, ' + relations.length + ' claves foráneas')
