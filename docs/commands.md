# Comandos compartidos

Edita los bloques de este archivo y ejecuta `node docs/generate.mjs` desde la raíz. El generador sustituye los fragmentos delimitados por comentarios en ambos README. Cada bloque contiene comandos independientes.

## local

```bash
pnpm install
pnpm dev
pnpm test
pnpm lint
```

## build

```bash
pnpm build
pnpm start
```

## journey

```bash
pnpm test:journey
```

## deploy

```bash
pnpm run deploy
```

## docs

```bash
node docs/schema.mjs
node docs/generate.mjs
node docs/check.mjs
```
