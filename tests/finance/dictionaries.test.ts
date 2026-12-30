import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';

import { categoryLabel, categoryNames } from '../../lib/i18n/category-names.ts';
import { en } from '../../lib/i18n/dictionaries/en.ts';
import { es } from '../../lib/i18n/dictionaries/es.ts';

function flatten(source: object, prefix = ''): Map<string, string> {
  return new Map(
    Object.entries(source).flatMap(([key, value]) =>
      typeof value === 'string' ? [[prefix + key, value] as const] : [...flatten(value, `${prefix}${key}.`)],
    ),
  );
}

const english = flatten(en);
const spanish = flatten(es);

test('both languages have the same texts', () => {
  assert.deepEqual([...spanish.keys()].sort(), [...english.keys()].sort());
});

test('every text key written in the interface exists', () => {
  const root = new URL('../../', import.meta.url);
  const files = ['app', 'components', 'lib'].flatMap((folder) =>
    readdirSync(new URL(folder, root), { recursive: true, encoding: 'utf8' })
      .filter((file) => /\.tsx?$/.test(file))
      .map((file) => `${folder}/${file}`),
  );
  const missing = files.flatMap((file) =>
    [...readFileSync(new URL(file, root), 'utf8').matchAll(/\bt\('([\w.]+)'\)/g)]
      .map((match) => match[1])
      .filter((key) => !english.has(key))
      .map((key) => `${file}: ${key}`),
  );
  assert.deepEqual(missing, []);
});

test('Spanish questions open with their sign', () => {
  const unopened = [...spanish].filter(([, text]) => text.includes('?') && !text.includes('¿'));
  assert.deepEqual(unopened, []);
});

test('translates built-in categories and keeps personal names', () => {
  const t = (key: string, fallback?: string) => spanish.get(key) ?? fallback ?? key;
  assert.equal(categoryLabel({ name: 'Food', is_system: true }, t), 'Comida');
  assert.equal(categoryLabel({ name: 'Food', is_system: false }, t), 'Food');
});

test('a CSV file can use the stored or the Spanish name of a built-in category', () => {
  assert.deepEqual(categoryNames({ name: 'Food', is_system: true }), ['Food', 'Comida']);
  assert.deepEqual(categoryNames({ name: 'Mercado', is_system: false }), ['Mercado']);
});
