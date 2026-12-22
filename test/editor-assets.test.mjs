// El protocolo margen:// solo entrega al editor los archivos de editorAssets. Un modulo nuevo que falte en esa lista
// deja el editor en blanco, sin que falle ninguna otra prueba: paso con end-screen-guides.js (encargo 10).
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'

test('every module the editor loads is allowed by the margen protocol', async () => {
  const main = await readFile(new URL('../dist/main.js', import.meta.url), 'utf8')
  const source = /const editorAssets = \/(.+)\/;?\r?\n/.exec(main)
  assert.ok(source, 'no se encontró editorAssets en main.js')
  const allowed = new RegExp(source[1])
  const pending = ['editor.js']
  const seen = new Set(pending)
  while (pending.length) {
    const name = pending.pop()
    assert.ok(allowed.test(`/${name}`), `${name} falta en editorAssets`)
    const code = await readFile(new URL(`../dist/${name}`, import.meta.url), 'utf8')
    for (const [, next] of code.matchAll(/(?:from|import)\s*\(?\s*['"]\.\/([^'"]+)['"]/g)) {
      if (!seen.has(next)) { seen.add(next); pending.push(next) }
    }
  }
  assert.ok(seen.size > 5)
})
