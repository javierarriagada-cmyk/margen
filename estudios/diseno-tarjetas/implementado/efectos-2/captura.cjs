// Capturas de los efectos del encargo 4 dibujados por el código de Margen (dist/), no por las maquetas.
//
//   npm run build
//   npx electron estudios/diseno-tarjetas/implementado/efectos-2/captura.cjs   (en Linux sin pantalla: xvfb-run -a -s '-screen 0 2560x1440x24' npx electron --no-sandbox …)
//
// Sirve la raíz del repositorio en 127.0.0.1, abre tarjeta.html a 1920×1080 sin escalado sobre fondos/placa-oscura.png y
// guarda en esta carpeta: una tira de 8 cuadros de cada efecto (con ffmpeg) y el estado final a tamaño completo.
// El video de prueba se arma con ffmpeg a partir de fondos/imagen-prueba.png en una carpeta temporal.
const { app, BrowserWindow } = require('electron')
const http = require('node:http')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { execFileSync } = require('node:child_process')

const here = __dirname
const root = path.resolve(here, '../../../..')
const types = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.woff2': 'font/woff2', '.png': 'image/png', '.mp4': 'video/mp4' }
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'margen-efectos-'))
const video = path.join(tmp, 'video-prueba.mp4')
execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-loop', '1', '-i', path.join(root, 'estudios/diseno-tarjetas/fondos/imagen-prueba.png'),
  '-t', '3', '-vf', 'scale=1280:800,format=yuv420p', '-c:v', 'libx264', '-r', '25', video])

const tiras = [
  ['efecto=portada', 'portada-apertura', 4600], ['efecto=imagen', 'imagen-revelado', 2400], ['efecto=video', 'video-revelado', 2400],
  ['efecto=despedida', 'despedida-cierre-de-telon', 3300], ['efecto=despedida-salida', 'despedida-salida-comun', 1500],
  ['efecto=marcatexto&v=grafito', 'marcatexto-grafito', 1400], ['efecto=marcatexto&v=pagina', 'marcatexto-pagina', 1400],
]
const fotos = [
  ['efecto=portada&final=1', 'portada-apertura-final.png'], ['efecto=imagen&final=1', 'imagen-revelado-final.png'],
  ['efecto=video&final=1', 'video-revelado-final.png'], ['efecto=despedida&final=1', 'despedida-cierre-de-telon-final.png'],
  ['efecto=marcatexto&v=grafito&final=1', 'marcatexto-grafito-final.png'], ['efecto=marcatexto&v=pagina&final=1', 'marcatexto-pagina-final.png'],
  ['efecto=ninguno&marco=1&final=1', 'marco-vineta-solo.png'], ['efecto=marco&v=grafito&marco=1&final=1', 'marco-vineta-grafito.png'],
  ['efecto=marco&v=epigrafe&marco=1&final=1', 'marco-vineta-epigrafe.png'],
]

app.commandLine.appendSwitch('force-device-scale-factor', '1')
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required')
app.disableHardwareAcceleration()
app.whenReady().then(async () => {
  const server = http.createServer((req, res) => {
    const pathname = decodeURIComponent(new URL(req.url, 'http://x').pathname)
    const file = pathname === '/video-prueba.mp4' ? video : path.join(root, pathname)
    if ((file !== video && !file.startsWith(root)) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404).end(); return }
    res.writeHead(200, { 'content-type': types[path.extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-store' })
    fs.createReadStream(file).pipe(res)
  })
  await new Promise(r => server.listen(0, '127.0.0.1', r))
  const base = `http://127.0.0.1:${server.address().port}/estudios/diseno-tarjetas/implementado/efectos-2/tarjeta.html?`
  const win = new BrowserWindow({ width: 1920, height: 1080, useContentSize: true, show: true, frame: false, x: 0, y: 0,
    enableLargerThanScreen: true, webPreferences: { backgroundThrottling: false } })
  win.webContents.on('console-message', (_e, _level, message) => console.log('página:', message))
  const pintura = () => win.webContents.executeJavaScript('new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))')
  const abrir = async (query) => {
    win.setContentSize(1920, 1080)
    await win.loadURL(base + query)
    await win.webContents.executeJavaScript(`new Promise(r => { const t = setInterval(() => { if (window.listo) { clearInterval(t); r() } }, 30) })`)
    await new Promise(r => setTimeout(r, 300))
    await pintura()
  }
  const foto = async () => (await win.webContents.capturePage()).toPNG()
  for (const [query, out] of fotos) {
    await abrir(query)
    fs.writeFileSync(path.join(here, out), await foto())
    console.log('ok', out)
  }
  for (const [query, nombre, duracion] of tiras) {
    await abrir(query)
    const cuadros = fs.mkdtempSync(path.join(tmp, 'cuadros-'))
    for (let i = 0; i < 8; i++) {
      await win.webContents.executeJavaScript(`window.ir(${Math.round(duracion * i / 7)})`)
      await pintura()
      fs.writeFileSync(path.join(cuadros, `t${i}.png`), await foto())
    }
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', path.join(cuadros, 't%d.png'), '-vf', 'scale=480:270:flags=lanczos,tile=4x2',
      '-frames:v', '1', path.join(here, `${nombre}.png`)])
    console.log('ok', nombre)
  }
  server.close()
  fs.rmSync(tmp, { recursive: true, force: true })
  app.quit()
})
