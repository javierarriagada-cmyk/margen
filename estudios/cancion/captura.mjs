// Prueba del encargo 5 en la aplicación real, con una canción generada de 12 minutos, y capturas a 1920×1080.
//
//   npm run build
//   xvfb-run -a -s '-screen 0 2560x1440x24' npx electron --no-sandbox estudios/cancion/captura.mjs
//
// Genera la canción con ffmpeg (tonos y ruido) en una carpeta temporal, abre Margen con sus datos en otra carpeta
// temporal, elige la canción (el diálogo de archivo devuelve la generada), marca 8 tramos con la tecla M, hace zoom,
// arrastra un borde, sigue la reproducción, cierra el panel, guarda y mide. Al final borra la canción y los datos.
// Guarda las capturas en esta carpeta y escribe las medidas en medidas.json.
import { app, BrowserWindow, dialog } from 'electron'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { randomUUID } from 'node:crypto'

const here = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(here, '../..')
const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'margen-cancion-'))
const songFile = path.join(temporary, 'cancion-de-prueba.mp3')
const measures = {}
const log = (...args) => console.log('·', ...args)
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

// 12 minutos: un acorde que respira cada 7 s, frases de 26 s separadas por 4 s casi en silencio, y ruido de fondo.
let began = Date.now()
execFileSync('ffmpeg', ['-y', '-loglevel', 'error',
  '-f', 'lavfi', '-i', "aevalsrc='(0.32*sin(2*PI*196*t)+0.22*sin(2*PI*247*t)+0.16*sin(2*PI*294*t))*(0.55+0.45*sin(2*PI*t/7))*(0.15+0.85*lt(mod(t,30),26))|(0.32*sin(2*PI*196*t+1)+0.22*sin(2*PI*247*t)+0.16*sin(2*PI*392*t))*(0.55+0.45*sin(2*PI*t/7))*(0.15+0.85*lt(mod(t,30),26))':s=44100:d=720",
  '-f', 'lavfi', '-i', 'anoisesrc=d=720:c=pink:a=0.04:r=44100',
  '-filter_complex', '[1]aformat=channel_layouts=stereo[n];[0][n]amix=inputs=2:normalize=0', '-c:a', 'libmp3lame', '-b:a', '192k', songFile])
measures.cancion = { archivo: 'MP3 estéreo 44,1 kHz 192 kb/s generado con ffmpeg', duracion: '12:00', bytes: fs.statSync(songFile).size, generada_en_ms: Date.now() - began }
log('canción generada', measures.cancion)

// Un episodio guardado con portada, 7 citas y despedida, como lo deja Pegar guion.
const data = path.join(temporary, 'datos')
app.setPath('userData', data)
const episodeId = randomUUID()
// Textos inventados: el repositorio es público y no lleva letras de canciones reales.
const quotes = [
  'Primer tramo de prueba para medir el panel',
  'Segundo tramo de prueba con algo más de texto',
  'Tercer tramo de prueba en la mitad de la canción',
  'Cuarto tramo de prueba después de una pausa',
  'Quinto tramo de prueba con su propio final',
  'Sexto tramo de prueba hacia el cierre',
  'Séptimo tramo de prueba, el último',
]
const episode = {
  version: 1, id: episodeId, appearance: { size: 36, opacity: 78 }, cards: [
    { id: randomUUID(), kind: 'cover', title: 'Reyes que no quieren reyes', text: 'Una milonga de José Larralde', entranceEffect: 'apertura' },
    ...quotes.map((text) => ({ id: randomUUID(), kind: 'quote', title: 'Autor de prueba', text })),
    { id: randomUUID(), kind: 'farewell', title: 'Gracias por acompañarme', text: '' },
  ],
}
fs.mkdirSync(path.join(data, 'episodios', episodeId), { recursive: true })
fs.writeFileSync(path.join(data, 'episodios', episodeId, 'episode.json'), JSON.stringify(episode, null, 2))
dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [songFile] })

app.commandLine.appendSwitch('force-device-scale-factor', '1')
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required')
await import(pathToFileURL(path.join(root, 'dist/main.js')).href)
// Electron no emite ready hasta que termina la evaluación de un main ESM: el resto corre fuera de ella.
void app.whenReady().then(run).catch((error) => { console.error(error); app.exit(1) })

async function run() {
let win
while (!(win = BrowserWindow.getAllWindows()[0])) await wait(50)
await new Promise((resolve) => win.webContents.isLoading() ? win.webContents.once('did-finish-load', resolve) : resolve())
win.setPosition(0, 0)
win.setContentSize(1920, 1080)
win.webContents.on('console-message', (_event, _level, message) => console.log('página:', message))
const js = (code) => win.webContents.executeJavaScript(code)
const paint = () => js('new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))')
const until = async (code, label, limit = 120000) => {
  const start = Date.now()
  while (!(await js(code))) {
    if (Date.now() - start > limit) throw new Error(`Se agotó la espera: ${label}`)
    await wait(20)
  }
  return Date.now() - start
}
const shot = async (name) => {
  await paint()
  const image = await win.webContents.capturePage()
  const size = image.getSize()
  fs.writeFileSync(path.join(here, name), image.toPNG())
  log('captura', name, `${size.width}×${size.height}`)
}
const key = async (keyCode, char) => {
  win.webContents.sendInputEvent({ type: 'keyDown', keyCode })
  if (char) win.webContents.sendInputEvent({ type: 'char', keyCode: char })
  win.webContents.sendInputEvent({ type: 'keyUp', keyCode })
  await paint()
}
const rect = (selector) => js(`(() => { const r = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height } })()`)
const click = async (x, y) => {
  win.webContents.sendInputEvent({ type: 'mouseMove', x: Math.round(x), y: Math.round(y) })
  win.webContents.sendInputEvent({ type: 'mouseDown', x: Math.round(x), y: Math.round(y), button: 'left', clickCount: 1 })
  win.webContents.sendInputEvent({ type: 'mouseUp', x: Math.round(x), y: Math.round(y), button: 'left', clickCount: 1 })
  await paint()
}
const press = (id) => js(`document.getElementById(${JSON.stringify(id)}).click()`)
const notice = () => js(`document.getElementById('notice').textContent`)
const marking = () => js(`document.getElementById('song-marking').textContent`)

try {
  await until(`document.querySelectorAll('#episodes option').length > 1`, 'lista de episodios')
  await js(`(() => { const s = document.getElementById('episodes'); s.value = ${JSON.stringify(episodeId)}; s.dispatchEvent(new Event('change')) })()`)
  await until(`document.getElementById('title').value === 'Reyes que no quieren reyes'`, 'episodio abierto')
  log('episodio abierto; botón:', await js(`document.getElementById('choose-song').textContent`))

  // Elegir canción: copia, decodifica y calcula la forma de la onda.
  began = Date.now()
  await press('choose-song')
  const chosen = await until(`document.getElementById('notice').textContent.startsWith('Canción lista')`, 'canción elegida')
  measures.elegir_cancion_ms = chosen
  log('canción elegida en', chosen, 'ms ·', await notice())
  const songDir = path.join(data, 'episodios', episodeId, 'song')
  const peaksFile = fs.readdirSync(songDir).find((name) => name.endsWith('.peaks'))
  measures.forma_de_onda = { bytes: fs.statSync(path.join(songDir, peaksFile)).size }
  // Medición separada de decodificar y calcular picos, con el mismo código del panel.
  measures.decodificar_y_picos = await js(`(async () => {
    const { prepareSong } = await import('/song-panel.js')
    const episode = { id: ${JSON.stringify(episodeId)} }
    const name = ${JSON.stringify(fs.readdirSync(songDir).find((n) => n.endsWith('.mp3')))}
    const asset = { id: name.replace('.mp3', ''), name: 'x.mp3', extension: 'mp3' }
    const fresh = { ...asset }
    const timing = (await prepareSong(episode.id, fresh)).timing
    return { decodificar_ms_en_cache: Math.round(timing.decode), picos_ms: Math.round(timing.peaks) }
  })()`)
  log('picos', measures.decodificar_y_picos)

  // Abrir el panel.
  began = Date.now()
  await press('open-song')
  measures.abrir_panel_ms = await until(`document.getElementById('song-panel').open && document.getElementById('song-play').textContent === 'Reproducir'`, 'panel listo')
  log('panel abierto en', measures.abrir_panel_ms, 'ms ·', await marking())
  if (!(await marking()).startsWith('Marcando: Portada')) throw new Error('El panel no apunta a la portada')

  // Marcar 8 tramos con la tecla M: saltar con clic en la onda de arriba y pulsar M para inicio y final.
  const overview = await rect('#song-overview')
  const at = (seconds) => overview.x + (seconds / 720) * overview.width
  const plan = [[2.3, 14.5], [31.4, 55.2], [92, 117.6], [181.3, 203], [272.2, 296.9], [360.5, 385], [482, 508.4], [602.7, 628.1]]
  for (const [start, end] of plan) {
    await click(at(start + 0.3), overview.y + overview.height - 4)
    await key('M', 'm')
    await click(at(end), overview.y + overview.height - 4)
    await key('M', 'm')
  }
  const ranges = await js(`[...document.querySelectorAll('#song-list .song-row')].map((row) => [...row.querySelectorAll('input')].map((input) => input.value).join(' a '))`)
  log('tramos marcados', ranges)
  measures.tramos_marcados = ranges
  log('marca:', await marking())

  // Elegir la cita 3 en la lista, acercar con + y con la rueda, arrastrar su final.
  await js(`document.querySelectorAll('#song-list .song-pick')[3].click()`)
  await paint()
  await key('Plus', '+')
  const zoom = await rect('#song-zoom')
  win.webContents.sendInputEvent({ type: 'mouseWheel', x: Math.round(zoom.x + zoom.width / 2), y: Math.round(zoom.y + zoom.height / 2), deltaX: 0, deltaY: 240, canScroll: true })
  await paint()
  win.webContents.sendInputEvent({ type: 'mouseWheel', x: Math.round(zoom.x + zoom.width / 2), y: Math.round(zoom.y + zoom.height / 2), deltaX: 0, deltaY: -480, canScroll: true })
  await paint()
  // Volver a elegir la cita 3 la deja entera a la vista.
  await js(`document.querySelectorAll('#song-list .song-pick')[3].click()`)
  await paint()
    const before = await js(`document.querySelectorAll('#song-list .song-row')[3].querySelectorAll('input')[1].value`)
  const view = await js(`(() => { const r = document.getElementById('song-zoom').getBoundingClientRect(); return r })()`)
  // Busca el borde final en la vista ampliada: el píxel ocre más grueso a la derecha.
  const edgeX = await js(`(() => {
    const canvas = document.getElementById('song-zoom'); const ctx = canvas.getContext('2d')
    const row = ctx.getImageData(0, canvas.height - 6, canvas.width, 1).data
    let last = -1
    for (let x = 0; x < canvas.width; x++) { const i = x * 4; if (row[i] > 180 && row[i + 1] > 150 && row[i + 1] < 180 && row[i + 2] < 140) last = x }
    return last * canvas.getBoundingClientRect().width / canvas.width
  })()`)
  const y = zoom.y + zoom.height / 2
  const dragStart = Date.now()
    if (edgeX < 0) throw new Error('No se ve el final del tramo en la vista ampliada')
  const grab = zoom.x + edgeX - 5
  win.webContents.sendInputEvent({ type: 'mouseMove', x: Math.round(grab), y: Math.round(y) })
  win.webContents.sendInputEvent({ type: 'mouseDown', x: Math.round(grab), y: Math.round(y), button: 'left', clickCount: 1 })
  for (let step = 1; step <= 30; step++) {
    win.webContents.sendInputEvent({ type: 'mouseMove', x: Math.round(grab - step * 4), y: Math.round(y), button: 'left' })
    await paint()
  }
  win.webContents.sendInputEvent({ type: 'mouseUp', x: Math.round(grab - 120), y: Math.round(y), button: 'left', clickCount: 1 })
  await paint()
  const after = await js(`document.querySelectorAll('#song-list .song-row')[3].querySelectorAll('input')[1].value`)
  measures.arrastre = { final_antes: before, final_despues: after, ms_30_pasos: Date.now() - dragStart }
  log('arrastre del final de la cita 3:', before, '→', after)
  if (before === after) throw new Error('El arrastre no movió el borde')
  await key('Right')
  await key('Right')
  measures.arrastre.con_flechas = await js(`document.querySelectorAll('#song-list .song-row')[3].querySelectorAll('input')[1].value`)

  // Reproducir con Espacio desde el inicio del tramo y medir la fluidez mientras la vista sigue la reproducción.
  await js(`window.__frames = []; (function loop(t) { window.__frames.push(t); if (window.__frames.length < 600) requestAnimationFrame(loop) })(performance.now())`)
  await key('Space', ' ')
  await wait(400)
  const playing = await js(`document.getElementById('song-play').textContent`)
  const t0 = await js(`document.getElementById('song-time').textContent`)
  await wait(6000)
  const t1 = await js(`document.getElementById('song-time').textContent`)
  await shot('panel-12-minutos-sonando.png')
  const frames = await js(`(() => { const f = window.__frames; const d = f.slice(1).map((t, i) => t - f[i]); d.sort((a, b) => a - b);
    return { cuadros: d.length, mediana_ms: +d[Math.floor(d.length / 2)].toFixed(1), p95_ms: +d[Math.floor(d.length * .95)].toFixed(1), max_ms: +d.at(-1).toFixed(1), sobre_50ms: d.filter((x) => x > 50).length } })()`)
  measures.reproduccion = { boton: playing, tiempo_a_0_4_s: t0, tiempo_a_6_4_s: t1, cuadros: frames }
  log('reproducción', measures.reproduccion)
  await key('Space', ' ')

  // Captura del panel: 12 minutos, 8 tramos, la cita 3 elegida.
  await js(`document.querySelectorAll('#song-list .song-pick')[3].click()`)
  await paint()
  await shot('panel-12-minutos-8-tramos.png')

  // Escuchar todos seguidos: muestra el texto de la que suena; Esc lo detiene y deja el panel en esa tarjeta.
  await press('song-listen-all')
  await wait(1500)
  const now = await js(`document.getElementById('song-now').hidden ? '' : document.getElementById('song-now').textContent`)
  await key('Escape')
  await paint()
  measures.escuchar_todos = { suena: now, panel_abierto_tras_esc: await js(`document.getElementById('song-panel').open`), marcando: await marking() }
  log('escuchar todos', measures.escuchar_todos)

  // Cerrar el panel: genera los 8 WAV con sus fundidos.
  began = Date.now()
  const audioDir = path.join(data, 'episodios', episodeId, 'audio')
  const wavs = () => (fs.existsSync(audioDir) ? fs.readdirSync(audioDir).filter((name) => name.endsWith('.wav')).length : 0)
  await press('song-close')
  await until(`!document.getElementById('song-panel').open`, 'panel cerrado')
  while (wavs() < 8) {
    if (Date.now() - began > 60000) throw new Error('Se agotó la espera: 8 WAV')
    await wait(20)
  }
  await until(`!document.getElementById('save').disabled`, 'WAV listos')
  measures.generar_8_wav_ms = Date.now() - began
  measures.ficha_portada_tras_cerrar = await js(`document.getElementById('audio-name').textContent`)
  log('8 WAV generados en', measures.generar_8_wav_ms, 'ms ·', measures.ficha_portada_tras_cerrar)
  await press('save')
  await until(`document.getElementById('notice').textContent === 'Episodio guardado.' && !document.getElementById('open-song').disabled`, 'guardado')
  const saved = JSON.parse(fs.readFileSync(path.join(data, 'episodios', episodeId, 'episode.json'), 'utf8'))
  measures.guardado = {
    wav_en_carpeta: fs.readdirSync(audioDir).length,
    tarjetas_con_tramo: saved.cards.filter((card) => card.songRange).length,
    portada: saved.cards[0].songRange,
    archivos_cancion: fs.readdirSync(songDir).length,
  }
  log('guardado', measures.guardado)

  // Corregir un tramo días después: otro valor escrito en la lista regenera solo ese WAV y borra el viejo al guardar.
  await press('open-song')
  await until(`document.getElementById('song-panel').open`, 'panel reabierto')
  await js(`(() => { const input = document.querySelectorAll('#song-list .song-row')[1].querySelectorAll('input')[0]; input.value = '31,9'; input.dispatchEvent(new Event('change')) })()`)
  await press('song-close')
  await until(`!document.getElementById('song-panel').open`, 'panel cerrado tras corregir')
  while (wavs() < 9) {
    if (Date.now() - began > 120000) throw new Error('Se agotó la espera: WAV corregido')
    await wait(20)
  }
  await until(`!document.getElementById('save').disabled`, 'corregido')
  await press('save')
  await until(`document.getElementById('notice').textContent === 'Episodio guardado.' && !document.getElementById('open-song').disabled`, 'guardado otra vez')
  measures.corregir = { wav_en_carpeta: fs.readdirSync(audioDir).length, cita_1: JSON.parse(fs.readFileSync(path.join(data, 'episodios', episodeId, 'episode.json'), 'utf8')).cards[1].songRange }
  log('corrección', measures.corregir)

  // Reabrir el episodio (recargando el editor): el panel dibuja desde la forma de onda guardada antes de decodificar.
  win.webContents.reload()
  await new Promise((resolve) => win.webContents.once('did-finish-load', resolve))
  await until(`document.querySelectorAll('#episodes option').length > 1`, 'lista tras recargar')
  await js(`(() => { const s = document.getElementById('episodes'); s.value = ${JSON.stringify(episodeId)}; s.dispatchEvent(new Event('change')) })()`)
  await until(`document.getElementById('title').value === 'Reyes que no quieren reyes'`, 'episodio reabierto')
  await press('open-song')
  const drawn = await until(`(() => { const c = document.getElementById('song-overview'); if (!c.width) return false
    const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; for (let i = 0; i < d.length; i += 4) if (d[i] > 120 && d[i] < 160) return true; return false })()`, 'onda dibujada')
  const stillDecoding = await js(`document.getElementById('song-play').textContent === 'Preparando…'`)
  const ready = await until(`document.getElementById('song-play').textContent === 'Reproducir'`, 'canción decodificada')
  measures.reabrir = { onda_dibujada_ms: drawn, aun_decodificando_al_dibujar: stillDecoding, lista_para_sonar_ms: drawn + ready }
  log('reabrir', measures.reabrir)
  await press('song-close')

  // Portada en la ficha del editor: «Ajustar en la canción» en lugar de «Recortar audio».
  measures.ficha_portada = await js(`({ ajustar: !document.getElementById('adjust-song').hidden, recortar: !document.getElementById('trim-clip').hidden,
    grabar: !document.getElementById('record-clip').hidden, audio: document.getElementById('audio-name').textContent })`)
  log('ficha de la portada', measures.ficha_portada)
  await shot('editor-portada-con-tramo.png')

  // Grabación: la portada aparece en silencio en OBS; recargar la fuente la muestra sin animación ni audio.
  await press('start')
  await until(`!document.getElementById('record').hidden`, 'modo grabación')
  const obs = new BrowserWindow({ width: 1920, height: 1080, useContentSize: true, show: true, frame: false, transparent: false, backgroundColor: '#000000',
    webPreferences: { backgroundThrottling: false, autoplayPolicy: 'no-user-gesture-required' } })
  await obs.loadURL('http://127.0.0.1:17378/')
  await wait(1500)
  obs.webContents.reload()
  await new Promise((resolve) => obs.webContents.once('did-finish-load', resolve))
  await wait(400)
  measures.obs_recargada = await obs.webContents.executeJavaScript(`({ portada: !!document.querySelector('.card--cover'), reproductor: !!document.querySelector('.card--cover .card-audio'),
    animaciones_corriendo: document.getAnimations().filter((a) => a.playState === 'running').length,
    audio_sonando: [...document.querySelectorAll('audio')].some((a) => !a.paused) })`)
  measures.obs_estado_audio = await js(`document.getElementById('play-state').textContent`)
  await js(`document.getElementById('play').click()`)
  await wait(800)
  // El overlay reproduce con new Audio() fuera del DOM y avisa al editor; se lee el estado que muestra el editor.
  measures.obs_tras_reproducir = await js(`document.getElementById('play-state').textContent`)
  log('OBS', measures.obs_recargada, measures.obs_tras_reproducir)
  obs.close()
  await press('stop')
} catch (error) {
  console.error('FALLÓ:', error)
  measures.error = String(error?.stack ?? error)
  await shot('error.png').catch(() => {})
}

// La portada con su reproductor y el efecto Apertura, dibujada por dist/card.js sobre placa-oscura.png.
const types = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.woff2': 'font/woff2', '.png': 'image/png' }
const server = http.createServer((req, res) => {
  const file = path.join(root, decodeURIComponent(new URL(req.url, 'http://x').pathname))
  if (!file.startsWith(root) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404).end(); return }
  res.writeHead(200, { 'content-type': types[path.extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-store' })
  fs.createReadStream(file).pipe(res)
})
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
const card = new BrowserWindow({ width: 1920, height: 1080, useContentSize: true, show: true, frame: false, x: 0, y: 0, webPreferences: { backgroundThrottling: false } })
const base = `http://127.0.0.1:${server.address().port}/estudios/cancion/portada.html?`
const open = async (query) => {
  await card.loadURL(base + query)
  await card.webContents.executeJavaScript(`new Promise(r => { const t = setInterval(() => { if (window.listo) { clearInterval(t); r() } }, 30) })`)
  await wait(250)
  await card.webContents.executeJavaScript('new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))')
}
for (const [query, name] of [['final=1', 'portada-apertura-con-tramo.png'], ['final=1&sonando=1', 'portada-apertura-con-tramo-sonando.png']]) {
  await open(query)
  fs.writeFileSync(path.join(here, name), (await card.webContents.capturePage()).toPNG())
  log('captura', name)
}
// Entrada: 8 cuadros entre 0 y 6 s; el reproductor aparece después del subtítulo.
await open('')
const frames = fs.mkdtempSync(path.join(os.tmpdir(), 'margen-portada-'))
for (let index = 0; index < 8; index++) {
  await card.webContents.executeJavaScript(`window.ir(${Math.round(6000 * index / 7)})`)
  await card.webContents.executeJavaScript('new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))')
  fs.writeFileSync(path.join(frames, `t${index}.png`), (await card.webContents.capturePage()).toPNG())
}
execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', path.join(frames, 't%d.png'), '-vf', 'scale=480:270:flags=lanczos,tile=4x2',
  '-frames:v', '1', path.join(here, 'portada-apertura-entrada.png')])
fs.rmSync(frames, { recursive: true, force: true })
log('captura portada-apertura-entrada.png')
server.close()

fs.writeFileSync(path.join(here, 'medidas.json'), `${JSON.stringify(measures, null, 2)}\n`)
// Ninguna canción queda en el repositorio ni en el disco.
fs.rmSync(temporary, { recursive: true, force: true })
log('canción y datos temporales borrados:', !fs.existsSync(temporary))
app.exit(measures.error ? 1 : 0)
}
