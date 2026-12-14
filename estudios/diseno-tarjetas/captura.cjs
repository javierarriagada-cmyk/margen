// Vuelve a generar todas las capturas del estudio con el mismo Chromium que usa Margen (Electron).
//
//   npm run build                                       (las capturas "actual" usan dist/card.js y dist/ui/card.css)
//   npx electron estudios/diseno-tarjetas/captura.cjs   (en Linux sin pantalla: xvfb-run -a npx electron …)
//   … captura.cjs --solo=variante-verso                 (solo las salidas cuyo nombre contiene ese texto)
//
// Sirve la raíz del repositorio en 127.0.0.1 (los módulos ES no cargan desde file://), abre cada maqueta
// a 1920×1080 sin escalado y guarda el PNG en esta carpeta. Si existen fondos/real-clara.png y
// fondos/real-oscura.png (cuadros reales de cámara), las maquetas los usan en vez de las placas.
//
// Efectos: las maquetas congelan sus animaciones y window.ir(ms) las lleva a un instante exacto, así
// cada cuadro es el mismo en cualquier equipo. De cada efecto salen una tira de 8 cuadros
// (efectos/<nombre>.png) y, si hay ffmpeg, un video a 25 cuadros por segundo (efectos/<nombre>.mp4).
const { app, BrowserWindow } = require('electron')
const http = require('node:http')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { execFileSync } = require('node:child_process')

const here = __dirname
const root = path.resolve(here, '../..')
const types = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.mjs': 'text/javascript',
  '.woff2': 'font/woff2', '.png': 'image/png', '.jpg': 'image/jpeg', '.html?': 'text/html' }

const fotos = []      // [página, salida, ancho, alto]
const efectos = []    // [página, nombre, duración en ms]
// Primero las placas y la imagen de prueba: las demás capturas las usan.
for (const tono of ['clara', 'oscura']) fotos.push([`fondos/placa.html?tono=${tono}`, `fondos/placa-${tono}.png`])
fotos.push(['fondos/imagen-prueba.html', 'fondos/imagen-prueba.png', 1600, 1000])
const variantes = ['grafito', 'verso', 'pagina', 'epigrafe', 'cierre']
for (const cita of ['corta', 'larga']) for (const fondo of ['clara', 'oscura']) {
  fotos.push([`maquetas/actual.html?fondo=${fondo}&cita=${cita}`, `actual-${cita}-${fondo}.png`])
  for (const v of variantes) fotos.push([`maquetas/variantes.html?v=${v}&fondo=${fondo}&cita=${cita}`, `variante-${v}-${cita}-${fondo}.png`])
}
for (const fondo of ['clara', 'oscura']) {
  fotos.push([`maquetas/variantes.html?v=grafito&fa=.25&fondo=${fondo}&cita=larga`, `transparencia-grafito-fondo25-${fondo}.png`])
  fotos.push([`maquetas/variantes.html?v=grafito&fa=0&fondo=${fondo}&cita=larga`, `transparencia-grafito-sinfondo-${fondo}.png`])
  fotos.push([`maquetas/variantes.html?v=verso&fa=0&fondo=${fondo}&cita=corta`, `transparencia-verso-sinhalo-${fondo}.png`])
  fotos.push([`maquetas/variantes.html?v=grafito&marco=vineta&fondo=${fondo}&cita=larga`, `marco-vineta-grafito-${fondo}.png`])
  fotos.push([`maquetas/variantes.html?v=pagina&marco=franja&fondo=${fondo}&cita=larga`, `marco-franja-pagina-${fondo}.png`])
  fotos.push([`maquetas/variantes.html?v=verso&marco=margen&fondo=${fondo}&cita=corta`, `marco-margen-verso-${fondo}.png`])
}
fotos.push(['maquetas/variantes.html?v=grafito&fa=0&letra=tinta&fondo=clara&cita=larga', 'transparencia-grafito-sinfondo-tinta-clara.png'])
fotos.push(['maquetas/variantes.html?v=cierre&marco=margen&fondo=oscura&cita=corta', 'marco-margen-cierre-oscura.png'])
fotos.push(['maquetas/variantes.html?v=epigrafe&marco=vineta&fondo=clara&cita=corta', 'marco-vineta-epigrafe-clara.png'])
fotos.push(['maquetas/secuencia.html', 'secuencia-guion-clipboard.png'])

const a = 'maquetas/actual.html?fondo=oscura&'
for (const [q, n, d] of [['efecto=fade&cita=larga', 'cita-fundido', 2000], ['efecto=rise&cita=larga', 'cita-ascenso', 2000],
  ['efecto=reveal&cita=larga', 'cita-revelado', 2000], ['efecto=cambio', 'cambio-de-cita', 2400],
  ['efecto=subrayado&cita=corta', 'resaltado-subrayado', 1400], ['efecto=ampliacion&cita=corta', 'resaltado-ampliacion', 1800],
  ['efecto=portada', 'portada-capas', 3600], ['efecto=portada-fundido', 'portada-fundido', 2000],
  ['efecto=imagen', 'imagen-galeria', 3000], ['efecto=video', 'video-fundido', 2000], ['efecto=despedida', 'despedida-fundido', 2000]]) {
  efectos.push([a + q, `actual-${n}`, d])
}
const p = 'maquetas/variantes.html?'
for (const [q, n, d] of [['v=grafito&cita=larga&fondo=oscura&efecto=entrada', 'grafito-verso-a-verso', 2800],
  ['v=verso&cita=corta&fondo=clara&efecto=entrada', 'verso-desenfoque-a-foco', 2000],
  ['v=pagina&cita=larga&fondo=oscura&efecto=entrada', 'pagina-se-apoya', 2000],
  ['v=epigrafe&cita=corta&fondo=oscura&efecto=entrada', 'epigrafe-fuente-primero', 2400],
  ['v=cierre&cita=corta&fondo=oscura&efecto=entrada', 'cierre-palabra-por-palabra', 2600],
  ['v=grafito&cita=larga&fondo=oscura&efecto=salida', 'salida-comun', 1800],
  ['v=grafito&v2=pagina&cita=corta&fondo=oscura&efecto=cambio', 'cambio-entre-variantes', 3400],
  ['v=grafito&cita=corta&fondo=oscura&efecto=marca', 'resaltado-marcatexto', 1500],
  ['v=grafito&cita=corta&fondo=oscura&efecto=foco', 'resaltado-ampliacion', 1500],
  ['pieza=portada&fondo=oscura&efecto=entrada', 'portada-apertura', 4600],
  ['pieza=imagen&fondo=oscura&efecto=entrada', 'imagen-revelado', 3000],
  ['pieza=video&fondo=oscura&efecto=entrada', 'video-revelado', 3000],
  ['pieza=despedida&fondo=oscura&efecto=entrada', 'despedida-cierre', 5600]]) {
  efectos.push([p + q, `propuesta-${n}`, d])
}
const solo = process.argv.find(x => x.startsWith('--solo='))?.slice(7)
const hayFfmpeg = (() => { try { execFileSync('ffmpeg', ['-version'], { stdio: 'ignore' }); return true } catch { return false } })()

app.commandLine.appendSwitch('force-device-scale-factor', '1')
app.disableHardwareAcceleration()
app.whenReady().then(async () => {
  const server = http.createServer((req, res) => {
    const file = path.join(root, decodeURIComponent(new URL(req.url, 'http://x').pathname))
    if (!file.startsWith(root) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404).end(); return }
    res.writeHead(200, { 'content-type': types[path.extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-store' })
    fs.createReadStream(file).pipe(res)
  })
  await new Promise(r => server.listen(0, '127.0.0.1', r))
  const base = `http://127.0.0.1:${server.address().port}/estudios/diseno-tarjetas/`
  const win = new BrowserWindow({ width: 1920, height: 1080, useContentSize: true, show: true, frame: false, x: 0, y: 0,
    enableLargerThanScreen: true, webPreferences: { backgroundThrottling: false } })
  const abrir = async (page, w = 1920, h = 1080) => {
    win.setContentSize(w, h)
    await win.loadURL(base + page)
    await win.webContents.executeJavaScript(`new Promise(r => { const t = setInterval(() => { if (window.listo) { clearInterval(t); r() } }, 30) })
      .then(() => document.fonts.ready).then(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))))`)
  }
  const foto = async () => (await win.webContents.capturePage()).toPNG()
  const esperarPintura = () => win.webContents.executeJavaScript('new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))')

  for (const [page, out, w, h] of fotos) {
    if (solo && !out.includes(solo)) continue
    // Las páginas de fondo no tienen window.listo: se marcan al terminar de cargar.
    if (page.startsWith('fondos/')) { win.setContentSize(w ?? 1920, h ?? 1080); await win.loadURL(base + page); await esperarPintura() }
    else await abrir(page)
    // Un respiro antes de capturar: sin él, alguna captura salió sin la tarjeta pintada.
    await new Promise(r => setTimeout(r, 250)); await esperarPintura()
    fs.writeFileSync(path.join(here, out), await foto())
    console.log('ok', out)
  }
  fs.mkdirSync(path.join(here, 'efectos'), { recursive: true })
  for (const [page, nombre, duracion] of efectos) {
    if (solo && !nombre.includes(solo)) continue
    await abrir(page)
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'margen-'))
    // Tira: 8 instantes repartidos entre 0 y el final.
    for (let i = 0; i < 8; i++) {
      await win.webContents.executeJavaScript(`window.ir(${Math.round(duracion * i / 7)})`)
      await esperarPintura()
      fs.writeFileSync(path.join(tmp, `t${i}.png`), await foto())
    }
    if (hayFfmpeg) {
      execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', path.join(tmp, 't%d.png'), '-vf', 'scale=480:270:flags=lanczos,tile=4x2',
        '-frames:v', '1', path.join(here, 'efectos', `${nombre}.png`)])
      // Video: 25 cuadros por segundo y medio segundo quieto al final para ver el estado de llegada.
      const cuadros = Math.round(duracion / 40)
      for (let f = 0; f <= cuadros + 12; f++) {
        await win.webContents.executeJavaScript(`window.ir(${Math.min(f, cuadros) * 40})`)
        await esperarPintura()
        fs.writeFileSync(path.join(tmp, `v${String(f).padStart(4, '0')}.png`), await foto())
      }
      execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', '25', '-i', path.join(tmp, 'v%04d.png'),
        '-vf', 'scale=960:540:flags=lanczos', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '24', '-movflags', '+faststart',
        path.join(here, 'efectos', `${nombre}.mp4`)])
    } else {
      for (let i = 0; i < 8; i++) fs.copyFileSync(path.join(tmp, `t${i}.png`), path.join(here, 'efectos', `${nombre}-${i}.png`))
    }
    fs.rmSync(tmp, { recursive: true, force: true })
    console.log('ok', 'efectos/' + nombre)
  }
  server.close()
  app.quit()
})
