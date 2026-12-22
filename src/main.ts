import { app, BrowserWindow, clipboard, dialog, globalShortcut, ipcMain, Menu, net, protocol, shell } from 'electron'
import type { IpcMainInvokeEvent } from 'electron'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { basename, extname, join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { open, stat } from 'node:fs/promises'
import { audioTypes, imageTypes, videoTypes } from './model.js'
import type { Action, AudioAsset, AudioCue, AudioState, Episode, EpisodeSong, SongChoice, SongRange } from './model.js'
import { maxSongVideoBytes, probeBytes, songSourceKind, songVideoExtensions, wavName } from './song-source.js'
import { cleanupMessage, EpisodeStore, newEpisode } from './store.js'
import { closeChoice, closeDialog, confirmClose } from './close.js'
import { Recording } from './session.js'
import { OverlayServer } from './server.js'
import { localAddresses, RemoteControl } from './remote.js'

const directory = fileURLToPath(new URL('.', import.meta.url))
const editorUrl = 'margen://editor/ui/editor.html'
const editorAssets = /^\/(?:ui\/(?:editor\.html|(?:editor|card)\.css|fonts\/[a-z0-9-]+\.woff2)|(?:editor|audio-editor|preview-layout|wav|card|model|script-html|script-import|script-episode|variants|song|song-panel|song-times|end-screen-guides)\.js)$/
const shortcuts: [string, string, Action][] = [
  ['Left', '←', 'previous'],
  ['Right', '→', 'next'],
  ['Down', '↓', 'audio'],
  ['Up', '↑', 'visibility'],
]

app.setName('Margen')
protocol.registerSchemesAsPrivileged([{ scheme: 'margen', privileges: { standard: true, secure: true, stream: true, supportFetchAPI: true } }])
let window: BrowserWindow | undefined

if (!app.requestSingleInstanceLock()) app.quit()
else {
  app.on('second-instance', () => {
    if (window?.isMinimized()) window.restore()
    window?.show()
    window?.focus()
  })
  void app.whenReady().then(start).catch((error) => {
    dialog.showErrorBox('Margen no pudo iniciarse', String(error.message ?? error))
    app.quit()
  })
}

async function start() {
  const store = new EpisodeStore(join(app.getPath('userData'), 'episodios'))
  // Antes de mostrar la lista y de cualquier edición (Margen es de una sola instancia, así que no hay nada a medio
  // editar), lo que dejó una sesión cerrada sin guardar va a la Papelera de Windows. Si algo falla, Margen abre igual.
  let cleanup: { message: string; error: boolean } | null = null
  try {
    const report = await store.trashUnsaved((path) => shell.trashItem(path))
    const message = cleanupMessage(report)
    if (message) cleanup = { message, error: report.failed > 0 }
  } catch {
    cleanup = { message: 'No se pudo revisar la carpeta de episodios en busca de archivos sin guardar.', error: true }
  }
  // Encargo 9: la grabación de video elegida en «Elegir canción», de la que el editor saca el sonido. El editor no
  // recibe la ruta ni acceso al disco: solo un código para leer ese único archivo, una sola vez, por
  // margen://editor/song-source/<código>. Elegir otra canción reemplaza el código anterior.
  let songSource: { token: string; path: string } | null = null
  protocol.handle('margen', (request) => {
    const url = new URL(request.url)
    if (url.host !== 'editor' || request.method !== 'GET') return new Response(null, { status: 404 })
    const chosen = /^\/song-source\/([a-f0-9-]{36})$/.exec(url.pathname)
    if (chosen) {
      const source = songSource
      if (!source || source.token !== chosen[1]) return new Response(null, { status: 404 })
      songSource = null
      return net.fetch(pathToFileURL(source.path).href).catch(() => new Response(null, { status: 404 }))
    }
    const media = /^\/(images|videos)\/([a-f0-9-]{36})\/([a-f0-9-]{36})\.([a-z0-9]+)$/.exec(url.pathname)
    if (media) {
      try {
        const [, kind, episodeId, id, extension] = media
        const path = kind === 'videos' ? store.videoPath(episodeId, { id, extension }) : store.imagePath(episodeId, { id, extension })
        const range = request.headers.get('range')
        return net.fetch(pathToFileURL(path).href, { headers: range ? { Range: range } : undefined })
          .catch(() => new Response(null, { status: 404 }))
      } catch {
        return new Response(null, { status: 404 })
      }
    }
    // La canción del episodio y su forma de onda: el panel las lee enteras para dibujar y generar los tramos.
    const song = /^\/(songs|peaks)\/([a-f0-9-]{36})\/([a-f0-9-]{36})\.([a-z0-9]+)$/.exec(url.pathname)
    if (song) {
      try {
        const [, kind, episodeId, id, extension] = song
        const path = kind === 'peaks' ? store.peaksPath(episodeId, `${id}.${extension}`) : store.songPath(episodeId, { id, extension })
        return net.fetch(pathToFileURL(path).href).catch(() => new Response(null, { status: 404 }))
      } catch {
        return new Response(null, { status: 404 })
      }
    }
    if (!editorAssets.test(url.pathname)) {
      return new Response(null, { status: 404 })
    }
    return net.fetch(pathToFileURL(join(directory, url.pathname.slice(1))).href)
  })
  const recording: Recording = new Recording((message) => {
    if (message.type === 'cue' && !recording.connection) {
      window?.webContents.send('session:changed', recording.info)
      window?.webContents.send('session:local-audio', message)
    } else server.broadcast(message)
  }, () => {
    if (window && !window.isDestroyed()) window.webContents.send('session:changed', recording.info)
  })
  const server = new OverlayServer(directory, recording, store)
  const remote = new RemoteControl(recording)
  try {
    recording.url = await server.listen()
  } catch {
    recording.serverError = 'No se pudo abrir el puerto local 17378. Libera el puerto y vuelve a abrir Margen.'
  }

  window = new BrowserWindow({
    width: 1350, height: 885, minWidth: 840, minHeight: 620, title: 'Margen',
    backgroundColor: '#181918', autoHideMenuBar: true, show: false,
    webPreferences: {
      preload: join(directory, 'preload.cjs'), contextIsolation: true, sandbox: true, nodeIntegration: false,
      autoplayPolicy: 'no-user-gesture-required',
    },
  })
  const editor = window
  editor.webContents.on('context-menu', (_event, { isEditable, editFlags, menuSourceType }) => {
    if (!isEditable) return
    Menu.buildFromTemplate([
      { role: 'cut', label: 'Cortar', enabled: editFlags.canCut },
      { role: 'copy', label: 'Copiar', enabled: editFlags.canCopy },
      { role: 'paste', label: 'Pegar', enabled: editFlags.canPaste },
      { type: 'separator' },
      { role: 'selectAll', label: 'Seleccionar todo', enabled: editFlags.canSelectAll },
    ]).popup({ window: editor, sourceType: menuSourceType })
  })
  editor.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  editor.webContents.on('will-navigate', (event) => event.preventDefault())
  editor.webContents.session.setPermissionRequestHandler((contents, permission, callback, details) => {
    callback(contents === editor.webContents && permission === 'media' && details.isMainFrame &&
      details.requestingUrl === editorUrl && 'mediaTypes' in details &&
      details.mediaTypes?.length === 1 && details.mediaTypes[0] === 'audio')
  })
  editor.webContents.session.setPermissionCheckHandler((contents, permission, _origin, details) => (
    contents === editor.webContents && permission === 'media' && details.isMainFrame &&
    details.requestingUrl === editorUrl && details.mediaType === 'audio'
  ))
  // El editor avisa cuando tiene cambios sin guardar; al cerrar (×, Alt+F4 o la barra de tareas) se pregunta.
  let editorDirty = false
  let closeAllowed = false
  let closing = false
  // Los cambios del episodio los pregunta el cierre de la ventana; esto queda para una toma de audio en curso.
  editor.webContents.on('will-prevent-unload', (event) => {
    const choice = dialog.showMessageBoxSync(editor, {
      type: 'warning', title: 'Toma de audio sin terminar', message: 'Hay una toma de audio sin terminar.',
      buttons: ['Seguir editando', 'Cerrar'], defaultId: 0, cancelId: 0,
    })
    if (choice === 1) event.preventDefault()
    // Si se sigue editando, un próximo cierre vuelve a preguntar por los cambios.
    else closeAllowed = false
  })

  let saveRequest = 0
  const saves = new Map<number, (saved: boolean) => void>()
  function saveFromEditor() {
    return new Promise<boolean>((resolve) => {
      const id = ++saveRequest
      saves.set(id, resolve)
      editor.webContents.send('editor:save-request', id)
    })
  }
  editor.webContents.on('render-process-gone', () => {
    editorDirty = false
    for (const resolve of saves.values()) resolve(false)
    saves.clear()
  })
  editor.on('close', (event) => {
    if (closeAllowed || !editorDirty) return
    event.preventDefault()
    if (closing) return
    closing = true
    void confirmClose({
      dirty: editorDirty,
      leaveRecording: () => {
        if (!recording.info.active) return
        remote.stop()
        globalShortcut.unregisterAll()
        recording.stop()
      },
      ask: async () => closeChoice((await dialog.showMessageBox(editor, closeDialog)).response),
      save: saveFromEditor,
    }).then((close) => {
      if (!close || editor.isDestroyed()) return
      closeAllowed = true
      editor.close()
    }).finally(() => { closing = false })
  })

  function handle<Args extends unknown[], Result>(channel: string, method: (...args: Args) => Result) {
    ipcMain.handle(channel, (event: IpcMainInvokeEvent, ...args: Args) => {
      if (event.sender !== editor.webContents || event.senderFrame !== editor.webContents.mainFrame) {
        throw new Error('Acceso no permitido.')
      }
      return method(...args)
    })
  }

  handle('episodes:create', newEpisode)
  handle('editor:dirty', (dirty: boolean) => { editorDirty = dirty === true })
  handle('editor:save-done', (id: number, saved: boolean) => {
    saves.get(id)?.(saved === true)
    saves.delete(id)
  })
  // La línea de estado cuenta la limpieza una sola vez.
  handle('episodes:cleanup-report', () => {
    const report = cleanup
    cleanup = null
    return report
  })
  handle('episodes:list', () => store.list())
  handle('episodes:open', (id: string) => store.open(id))
  handle('episodes:save', (episode: Episode) => store.save(episode))
  handle('episodes:delete', async (id: string, dirty: boolean) => {
    if (recording.info.active) throw new Error('Vuelve al editor para eliminar el episodio.')
    const episode = await store.load(id)
    const title = episode.cards[0].title.trim() || 'Episodio sin título'
    const choice = await dialog.showMessageBox(editor, {
      type: 'warning', title: 'Eliminar episodio', message: `¿Eliminar «${title}»?`,
      detail: `El episodio y sus archivos locales se moverán a la Papelera de Windows.${dirty ? ' Los cambios sin guardar se descartarán.' : ''}`,
      buttons: ['Cancelar', 'Mover a la Papelera'], defaultId: 0, cancelId: 0,
    })
    if (choice.response !== 1) return false
    try { await store.trashEpisode(id, (path) => shell.trashItem(path)) } catch {
      throw new Error('No se pudo mover el episodio a la Papelera de Windows.')
    }
    return true
  })
  handle('episodes:read-audio', (id: string, asset: AudioAsset) => store.readAudio(id, asset))
  handle('episodes:save-clip', (id: string, bytes: ArrayBuffer) => store.saveClip(id, bytes))
  // Encargo 9: además de los audios de siempre acepta grabaciones de OBS (mp4, mkv, mov y webm con video). Un audio
  // se copia como hasta ahora; de un video solo se entrega al editor el código para leerlo y el nombre que tendrá,
  // y el editor saca el sonido y lo guarda con episodes:save-song-wav. El archivo de origen no se toca.
  handle('episodes:import-song', async (id: string): Promise<SongChoice | null> => {
    songSource = null
    const audio = Object.keys(audioTypes)
    const selected = await dialog.showOpenDialog(editor, {
      title: 'Elegir la canción del episodio', properties: ['openFile'],
      filters: [
        { name: 'Audio o grabación de OBS', extensions: [...new Set([...audio, ...songVideoExtensions])] },
        { name: 'Archivos de audio', extensions: audio },
        { name: 'Grabaciones de video', extensions: [...songVideoExtensions] },
      ],
    })
    if (selected.canceled) return null
    const path = selected.filePaths[0]!
    const extension = extname(path).slice(1).toLowerCase()
    // Un webm puede ser solo sonido: se miran sus pistas en los primeros bytes. Los demás se deciden por extensión.
    let head: Uint8Array | undefined
    if (extension === 'webm') {
      const file = await open(path, 'r')
      try {
        const buffer = Buffer.alloc(probeBytes)
        const { bytesRead } = await file.read(buffer, 0, probeBytes, 0)
        head = buffer.subarray(0, bytesRead)
      } finally {
        await file.close()
      }
    }
    const kind = songSourceKind(extension, head)
    if (kind === 'unsupported') throw new Error('Formato no compatible. Elige un audio (MP3, WAV, OGG, FLAC o M4A) o una grabación MP4, MKV, MOV o WEBM.')
    if (kind === 'audio') return { kind, asset: await store.importSong(id, path) }
    if ((await stat(path)).size > maxSongVideoBytes) throw new Error('La grabación es demasiado grande (más de 1 GiB). Exporta solo el audio y elige ese archivo.')
    songSource = { token: randomUUID(), path }
    return { kind, source: songSource.token, name: wavName(basename(path)) }
  })
  handle('episodes:save-song-wav', (id: string, name: string, bytes: ArrayBuffer) => store.saveSongWav(id, name, bytes))
  handle('episodes:save-song-peaks', (id: string, song: AudioAsset, bytes: ArrayBuffer) => store.saveSongPeaks(id, song, bytes))
  handle('episodes:save-song-clip', (id: string, range: SongRange, gain: number, bytes: ArrayBuffer) => store.saveSongClip(id, range, gain, bytes))
  handle('episodes:copy-song', (from: string, to: string, song: EpisodeSong) => store.copySong(from, to, song))
  handle('editor:paste', () => editor.webContents.paste())
  // Solo devuelve el HTML del portapapeles: el editor no necesita leer otros formatos ni escribir en él.
  // Electron 45 ya no trae clipboard.readHTML(); su reemplazo es leer el tipo text/html de read().
  handle('editor:read-script', async () => {
    for (const item of await clipboard.read()) {
      if (item.types.includes('text/html')) return (await item.getType('text/html')).text()
    }
    return ''
  })
  handle('episodes:import', async (id: string) => {
    const selected = await dialog.showOpenDialog(editor, {
      title: 'Importar audio para la cita', properties: ['openFile'],
      filters: [{ name: 'Archivos de audio', extensions: Object.keys(audioTypes) }],
    })
    return selected.canceled ? null : store.importAudio(id, selected.filePaths[0])
  })
  handle('episodes:import-image', async (id: string) => {
    const selected = await dialog.showOpenDialog(editor, {
      title: 'Importar imagen para la tarjeta', properties: ['openFile'],
      filters: [{ name: 'Archivos de imagen', extensions: Object.keys(imageTypes) }],
    })
    return selected.canceled ? null : store.importImage(id, selected.filePaths[0])
  })
  handle('episodes:import-video', async (id: string) => {
    const selected = await dialog.showOpenDialog(editor, {
      title: 'Importar video para la tarjeta', properties: ['openFile'],
      filters: [{ name: 'Archivos de video', extensions: Object.keys(videoTypes) }],
    })
    return selected.canceled ? null : store.importVideo(id, selected.filePaths[0])
  })
  handle('session:get', () => recording.info)
  handle('remote:addresses', () => recording.info.active ? localAddresses() : [])
  handle('remote:start', (address: string) => {
    if (!recording.info.active) throw new Error('Activa el modo grabación para usar el control remoto.')
    if (!localAddresses().some((item) => item.address === address)) throw new Error('Selecciona una dirección de red local disponible.')
    return remote.start(address)
  })
  handle('remote:stop', () => remote.stop())
  handle('session:copy', async () => { if (recording.url) await clipboard.writeText(recording.url) })
  handle('session:act', (action: Action) => {
    if (action === 'previous' || action === 'next' || action === 'audio' || action === 'quote-audio' ||
      action === 'visibility' || action === 'highlight') recording.act(action)
  })
  handle('session:report-local-audio', (cue: AudioCue, state: AudioState) => {
    if (state === 'playing' || state === 'paused' || state === 'ended' || state === 'error') {
      recording.report(cue.revision, cue.command, state, true)
    }
  })
  handle('session:start', async (episode: Episode) => {
    if (!episode.cards?.[0]?.title.trim()) throw new Error('Escribe el título del episodio antes de grabar.')
    await store.save(episode)
    remote.stop()
    globalShortcut.unregisterAll()
    recording.conflicts = shortcuts.filter(([key, , action]) => !globalShortcut.register(key, () => recording.act(action)))
      .map(([, label]) => label)
    recording.start(episode)
  })
  handle('session:stop', () => {
    remote.stop()
    globalShortcut.unregisterAll()
    recording.stop()
  })

  editor.once('ready-to-show', () => editor.show())
  editor.on('closed', () => { window = undefined })
  app.on('will-quit', () => {
    remote.stop()
    globalShortcut.unregisterAll()
    recording.stop()
    server.close()
  })
  app.on('window-all-closed', () => app.quit())
  await editor.loadURL(editorUrl)
}
