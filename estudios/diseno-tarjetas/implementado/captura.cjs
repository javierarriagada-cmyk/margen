// Capturas de las cinco variantes de cita dibujadas por el código de Margen (dist/), no por las maquetas.
//
//   npm run build
//   npx electron estudios/diseno-tarjetas/implementado/captura.cjs   (en Linux sin pantalla: xvfb-run -a -s '-screen 0 2560x1440x24' npx electron --no-sandbox …)
//
// Sirve la raíz del repositorio en 127.0.0.1, abre tarjeta.html a 1920×1080 sin escalado y guarda cada PNG en
// esta carpeta. Las entradas, la salida y los cambios salen como tira de 8 cuadros en efectos/ (y video si hay ffmpeg).
const { app, BrowserWindow } = require('electron')
const http = require('node:http')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { execFileSync } = require('node:child_process')

const here = __dirname
const root = path.resolve(here, '../../..')
const types = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.woff2': 'font/woff2', '.png': 'image/png' }

const variantes = ['grafito', 'verso', 'pagina', 'epigrafe', 'cierre']
const fotos = []
for (const v of variantes) for (const cita of ['corta', 'larga']) fotos.push([`v=${v}&cita=${cita}`, `${v}-${cita}-audio-oscura.png`])
// Página antes (93 %, el papel de la maqueta) y después (80 %, lo que pidió Javier), con la misma cita.
fotos.push(['v=pagina&cita=larga&opacidad=93', 'pagina-antes-93-larga-audio-oscura.png'])
fotos.push(['v=pagina&cita=larga', 'pagina-despues-80-larga-audio-oscura.png'])
const efectos = [
  ['v=grafito&cita=larga&efecto=entrada', 'entrada-grafito', 2800], ['v=verso&cita=corta&efecto=entrada', 'entrada-verso', 2800],
  ['v=pagina&cita=larga&efecto=entrada', 'entrada-pagina', 2800], ['v=epigrafe&cita=corta&efecto=entrada', 'entrada-epigrafe', 2800],
  ['v=cierre&cita=corta&efecto=entrada', 'entrada-cierre', 2800], ['v=grafito&cita=larga&efecto=salida', 'salida-comun', 1800],
  ['v=grafito&v2=pagina&cita=corta&efecto=cambio', 'cambio-grafito-a-pagina', 3500],
  ['v=grafito&cita=corta&efecto=cambio', 'cambio-misma-variante-grafito', 2800],
  ['v=cierre&cita=corta&efecto=cambio', 'cambio-misma-variante-cierre', 2800],
]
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
  const base = `http://127.0.0.1:${server.address().port}/estudios/diseno-tarjetas/implementado/tarjeta.html?`
  const win = new BrowserWindow({ width: 1920, height: 1080, useContentSize: true, show: true, frame: false, x: 0, y: 0,
    enableLargerThanScreen: true, webPreferences: { backgroundThrottling: false } })
  win.webContents.on('console-message', (_e, _level, message) => console.log('página:', message))
  const pintura = () => win.webContents.executeJavaScript('new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))')
  const abrir = async (query) => {
    win.setContentSize(1920, 1080)
    await win.loadURL(base + query)
    await win.webContents.executeJavaScript(`new Promise(r => { const t = setInterval(() => { if (window.listo) { clearInterval(t); r() } }, 30) })`)
    await new Promise(r => setTimeout(r, 250))
    await pintura()
  }
  const foto = async () => (await win.webContents.capturePage()).toPNG()
  for (const [query, out] of fotos) {
    await abrir(query + '&fondo=oscura')
    fs.writeFileSync(path.join(here, out), await foto())
    console.log('ok', out)
  }
  fs.mkdirSync(path.join(here, 'efectos'), { recursive: true })
  for (const [query, nombre, duracion] of efectos) {
    await abrir(query + '&fondo=oscura')
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'margen-'))
    for (let i = 0; i < 8; i++) {
      await win.webContents.executeJavaScript(`window.ir(${Math.round(duracion * i / 7)})`)
      await pintura()
      fs.writeFileSync(path.join(tmp, `t${i}.png`), await foto())
    }
    if (hayFfmpeg) {
      execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', path.join(tmp, 't%d.png'), '-vf', 'scale=480:270:flags=lanczos,tile=4x2',
        '-frames:v', '1', path.join(here, 'efectos', `${nombre}.png`)])
    } else {
      for (let i = 0; i < 8; i++) fs.copyFileSync(path.join(tmp, `t${i}.png`), path.join(here, 'efectos', `${nombre}-${i}.png`))
    }
    fs.rmSync(tmp, { recursive: true, force: true })
    console.log('ok', 'efectos/' + nombre)
  }
  server.close()
  app.quit()
})
