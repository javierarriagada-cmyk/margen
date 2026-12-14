import { cp, mkdir, mkdtemp, rename, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'

const require = createRequire(import.meta.url)
const binary = require('electron')
if (process.platform !== 'win32') throw new Error('Ejecuta el empaquetado en Windows.')
await mkdir('release', { recursive: true })
const output = await mkdtemp(join('release', 'Margen-'))
await cp(dirname(binary), output, { recursive: true })
await rename(join(output, 'electron.exe'), join(output, 'Margen.exe'))
const app = join(output, 'resources', 'app')
await mkdir(app, { recursive: true })
await cp('dist', join(app, 'dist'), { recursive: true })
await writeFile(join(app, 'package.json'), JSON.stringify({ name: 'margen', productName: 'Margen', version: '0.1.0', type: 'module', main: 'dist/main.js' }))
console.log(join(output, 'Margen.exe'))
