import { copyFile, cp, mkdir } from 'node:fs/promises'

// Cormorant Garamond (citas Verso y Cierre) viene en ui/fonts con su licencia OFL y se copia junto con ui.

await cp('ui', 'dist/ui', { recursive: true })
await mkdir('dist/ui/fonts', { recursive: true })
for (const font of ['inter', 'lora']) {
  const source = `node_modules/@fontsource/${font}`
  await copyFile(`${source}/LICENSE`, `dist/ui/fonts/${font}-LICENSE.txt`)
  for (const style of font === 'lora' ? ['400-normal', '400-italic'] : ['400-normal', '500-normal', '600-normal']) {
    const file = `${font}-latin-${style}.woff2`
    await copyFile(`${source}/files/${file}`, `dist/ui/fonts/${file}`)
  }
}
