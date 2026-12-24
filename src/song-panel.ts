// Panel «Canción del episodio» (encargos 5 y 6): dos ondas que se arrastran, la lista de tarjetas con el texto de cada
// cita, el marcado con la tecla M y el volumen de la canción, uno solo para todo el episodio.
// Dibuja desde la forma de onda guardada; la canción se decodifica una sola vez por sesión para sonar y para
// generar los WAV de los tramos.
import { parseSeconds } from './audio-editor.js'
import { clampGain, clampView as clampSongView, computePeaks, decodePeaks, encodePeaks, gainFactor, gainLabel, gainMax, gainMin, isDrag, levelGain, limitRange, markAtLimit, maxRangeSeconds, nextUnmarked, panView, peakLevel, peaksPerSecond, placeEdge, pressMark, roundTenth, saturates, songEnd, songTargets } from './song.js'
import type { MarkState, SongView } from './song.js'
import { encodeClip, encodeSong } from './wav.js'
import { applyPastedTimes, parsePastedTimes, pastedSummary } from './song-times.js'
import type { PastedTimes } from './song-times.js'
import type { AudioAsset, Card, Episode, EpisodeSong, SongRange } from './model.js'

type Peaks = { perSecond: number; duration: number; peaks: Uint8Array }
type Edge = 'start' | 'end'

const decoded = new Map<string, Promise<AudioBuffer>>()
const ochre = '197 166 121'
const decimal = new Intl.NumberFormat('es-CL', { minimumFractionDigits: 1, maximumFractionDigits: 1, useGrouping: false })

export function songUrl(episodeId: string, asset: AudioAsset) {
  return `/songs/${episodeId}/${asset.id}.${asset.extension}`
}

// La canción decodificada se guarda por identificador de archivo: al pegar un guion la copia conserva el mismo.
export function loadSong(episodeId: string, asset: AudioAsset) {
  let buffer = decoded.get(asset.id)
  if (!buffer) {
    buffer = fetch(songUrl(episodeId, asset)).then(async (response) => {
      if (!response.ok) throw new Error('No se encontró el archivo de la canción.')
      return new OfflineAudioContext(1, 1, 48000).decodeAudioData(await response.arrayBuffer())
    })
    buffer.catch(() => decoded.delete(asset.id))
    decoded.set(asset.id, buffer)
  }
  return buffer
}

// Al elegir la canción: la decodifica y calcula su forma de onda una sola vez.
export async function prepareSong(episodeId: string, asset: AudioAsset) {
  const began = performance.now()
  const buffer = await loadSong(episodeId, asset)
  const decodedAt = performance.now()
  const channels = Array.from({ length: buffer.numberOfChannels }, (_, index) => buffer.getChannelData(index))
  const peaks = computePeaks(channels, buffer.sampleRate)
  const done = performance.now()
  return {
    duration: buffer.duration, peaks: encodePeaks(peaks, peaksPerSecond, buffer.duration),
    values: peaks, timing: { decode: decodedAt - began, peaks: done - decodedAt },
  }
}

// Una vuelta del bucle de eventos, para que el aviso se pinte y la ventana responda mientras se escribe el WAV.
// Con setTimeout y no con requestAnimationFrame, que se detiene si la ventana queda minimizada.
const breathe = (wait = 0) => new Promise<void>((resolve) => setTimeout(resolve, wait))
const unreadableVideo = 'No se pudo leer el sonido de este video. Prueba con otra grabación o con un archivo de audio.'

// Encargo 9: saca el sonido de la grabación elegida (source es el código de un solo uso que dio el proceso
// principal) y lo guarda como la canción del episodio con save. decodeAudioData lee directamente el mp4 y el mkv de
// OBS, sin ffmpeg. Se guarda solo el sonido, como WAV de 16 bits con los canales y la frecuencia de lo
// decodificado. Lo decodificado queda en la memoria de la sesión para no decodificar de nuevo el WAV recién escrito:
// es el mismo sonido, salvo el redondeo a 16 bits, que los tramos tienen de todos modos.
export async function extractSong(source: string, save: (bytes: ArrayBuffer) => Promise<AudioAsset>) {
  await breathe(50)
  let buffer: AudioBuffer
  try {
    const response = await fetch(`/song-source/${source}`)
    if (!response.ok) throw new Error(unreadableVideo)
    buffer = await new OfflineAudioContext(1, 1, 48000).decodeAudioData(await response.arrayBuffer())
  } catch {
    throw new Error(unreadableVideo)
  }
  const asset = await save(await encodeSong(buffer, () => breathe()))
  decoded.set(asset.id, Promise.resolve(buffer))
  return asset
}

// El WAV de un tramo, con sus fundidos: lo que suena en la grabación.
export async function songClip(episodeId: string, song: EpisodeSong, range: SongRange, gain = song.gain ?? 0) {
  return encodeClip(await loadSong(episodeId, song.asset), range.start, range.end, true, gain)
}

export function clock(seconds: number) {
  const minutes = Math.floor(seconds / 60)
  const rest = seconds - minutes * 60
  return `${minutes}:${rest < 10 ? '0' : ''}${decimal.format(Math.floor(rest * 10 + 1e-6) / 10)}`
}

function firstWords(text: string, count = 6) {
  const words = text.trim().split(/\s+/).filter(Boolean)
  return words.slice(0, count).join(' ') + (words.length > count ? '…' : '')
}

export type SongPanelHost = {
  episode: () => Episode
  changed: () => void
  closed: (cardId?: string) => void
  // Genera de nuevo los WAV de los tramos (al cambiar el volumen) e informa el avance; falla si alguno no se pudo.
  regenerate: (progress: (done: number, total: number) => void) => Promise<void>
}

export function setupSongPanel(host: SongPanelHost) {
  const get = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T
  const dialog = get<HTMLDialogElement>('song-panel')
  const overview = get<HTMLCanvasElement>('song-overview')
  const zoom = get<HTMLCanvasElement>('song-zoom')
  const list = get<HTMLOListElement>('song-list')
  const marking = get('song-marking')
  const status = get('song-status')
  const now = get('song-now')
  const time = get('song-time')
  const playButton = get<HTMLButtonElement>('song-play')
  const timesDialog = get<HTMLDialogElement>('song-times')
  const timesText = get<HTMLTextAreaElement>('song-times-text')
  const timesResult = get('song-times-result')
  const timesApply = get<HTMLButtonElement>('song-times-apply')

  let episode: Episode
  let song: EpisodeSong
  let peaks: Peaks | null = null
  let buffer: AudioBuffer | null = null
  let channels: Float32Array[] = []
  let context: AudioContext | null = null
  let source: AudioBufferSourceNode | null = null
  let startedAt = 0
  let offset = 0
  let view: SongView = { start: 0, span: 30 }
  // La vista sigue la línea que suena salvo después de arrastrarla a mano; vuelve a seguirla con la próxima acción
  // que mueve la reproducción (Espacio, un clic para saltar, M, elegir un tramo, Escuchar tramo).
  let follow = true
  let pan: { x: number; y: number; view: SongView; moved: boolean; click: () => void; scale: number } | null = null
  let output: GainNode | null = null
  let peak = 0
  let adjusting = false
  let adjustAgain = false
  let adjustTimer = 0
  let selected: string | undefined
  let edge: Edge = 'start'
  const mark: MarkState = {}
  const drafts = new Map<string, Partial<SongRange>>()
  let drag: { id: string; edge: Edge; moved: boolean; x: number } | null = null
  // Cuadro Inicio o Final elegido con un clic: mientras lo haya, un clic en la onda grande escribe ahí ese segundo.
  // Sigue elegido aunque el foco pase a la onda, para poder escuchar y mover la vista antes de marcar.
  let aim: { id: string; edge: Edge } | null = null
  let listen: { audio: HTMLAudioElement; url: string; id: string; start: number; all: boolean; timer?: number } | null = null
  let frame = 0
  let open = false
  let overviewCache: HTMLCanvasElement | null = null
  let zoomCache: { canvas: HTMLCanvasElement; key: string } | null = null
  // Canción con que se escribió el texto de «Pegar tiempos»: con otra canción u otro episodio, el cuadro parte vacío.
  let lastTimesSong: EpisodeSong | null = null

  const duration = () => peaks?.duration ?? song.duration
  const targets = () => songTargets(episode.cards)
  const cardById = (id?: string) => episode.cards.find((card) => card.id === id)
  const number = (card: Card) => card.kind === 'cover' ? 'P' : String(targets().filter((item) => item.kind === 'quote').indexOf(card) + 1)
  // «la cita 8» o «la portada», para el aviso de tramo acortado.
  const shortName = (card: Card) => card.kind === 'cover' ? 'la portada' : `la cita ${number(card)}`
  const shortenedNotice = (card: Card) => `Tramo de ${shortName(card)} acortado a ${maxRangeSeconds} s.`
  const label = (card: Card) => card.kind === 'cover' ? 'Portada' : `cita ${number(card)} · ${firstWords(card.text) || 'sin texto'}`
  const gain = () => song.gain ?? 0
  const level = () => gainFactor(gain())

  function say(message = '', error = false) {
    status.textContent = message
    status.classList.toggle('error', error)
  }

  // Segundo que se oye ahora: lo programado menos la latencia de salida.
  function position() {
    if (listen) return Math.min(duration(), listen.start + listen.audio.currentTime)
    if (!source || !context) return offset
    const latency = (context.baseLatency || 0) + (context.outputLatency || 0)
    return Math.min(duration(), offset + Math.max(0, context.currentTime - startedAt - latency))
  }

  function stopSong() {
    if (!source) return
    offset = position()
    const playing = source
    source = null
    playing.onended = null
    playing.stop()
    updateTransport()
  }

  async function playSong() {
    stopListening(false)
    if (!buffer) { say('Preparando la canción para escucharla…'); return }
    context ??= new AudioContext()
    await context.resume()
    if (offset >= duration() - 0.05) offset = 0
    if (!output) {
      output = context.createGain()
      output.connect(context.destination)
    }
    output.gain.value = level()
    follow = true
    const node = context.createBufferSource()
    node.buffer = buffer
    node.connect(output)
    node.onended = () => {
      if (source !== node) return
      source = null
      offset = duration()
      updateTransport()
    }
    startedAt = context.currentTime
    node.start(0, offset)
    source = node
    updateTransport()
  }

  function seek(seconds: number) {
    follow = true
    const playing = !!source
    stopSong()
    offset = Math.max(0, Math.min(duration(), seconds))
    if (playing) void playSong()
    redraw()
  }

  function togglePlay() {
    if (listen) { stopListening(true); return }
    if (source) stopSong()
    else void playSong()
  }

  function updateTransport() {
    playButton.textContent = source ? 'Pausar' : buffer ? 'Reproducir' : 'Preparando…'
    playButton.disabled = !buffer
    const card = cardById(selected)
    for (const id of ['song-listen', 'song-remove', 'song-nudge-back', 'song-nudge-forward', 'song-edge-start', 'song-edge-end']) {
      get<HTMLButtonElement>(id).disabled = !card?.songRange || (id === 'song-listen' && !buffer) || (adjusting && id !== 'song-listen')
    }
    get<HTMLButtonElement>('song-gain-down').disabled = gain() <= gainMin
    get<HTMLButtonElement>('song-gain-up').disabled = gain() >= gainMax
    get<HTMLButtonElement>('song-level').disabled = !peaks
    get<HTMLButtonElement>('song-paste').disabled = adjusting
    get<HTMLButtonElement>('song-listen-all').disabled = !buffer || !targets().some((item) => item.songRange)
    get<HTMLButtonElement>('song-listen-all').textContent = listen?.all ? 'Detener' : 'Escuchar todos seguidos'
    get<HTMLButtonElement>('song-listen').textContent = listen && !listen.all ? 'Detener' : 'Escuchar tramo'
    get('song-edge-start').setAttribute('aria-pressed', String(edge === 'start'))
    get('song-edge-end').setAttribute('aria-pressed', String(edge === 'end'))
  }

  // La franja muestra la tarjeta que se está marcando y, debajo, el párrafo entero de la cita (o el título de la
  // portada) en hasta 3 líneas; el alto de las 3 líneas queda reservado para que la onda no salte.
  function updateMarking() {
    const target = cardById(mark.target)
    const heading = document.createElement('span')
    heading.className = 'song-marking-label'
    const text = document.createElement('span')
    text.className = 'song-marking-text'
    if (!target) heading.textContent = 'Todas las tarjetas tienen tramo. Elige una en la lista para rehacerla.'
    else {
      const name = target.kind === 'cover' ? 'Portada' : `cita ${number(target)}`
      heading.textContent = `Marcando: ${name}${aim ? ` · haz clic en el sonido para poner el ${edgeName(aim.edge)}`
        : mark.pending === undefined ? '' : ` · inicio en ${clock(mark.pending)}, M otra vez para el final`}`
      text.textContent = fullText(target)
      text.title = fullText(target)
    }
    marking.replaceChildren(heading, text)
  }

  function fullText(card: Card) {
    return card.kind === 'cover' ? card.title.trim() || 'Sin título' : card.text.trim() || 'Cita sin texto'
  }

  const edgeName = (which: Edge) => which === 'start' ? 'inicio' : 'final'

  // Elige (o suelta) el cuadro donde escribirá el próximo clic. No vuelve a crear la lista: perdería el foco del cuadro.
  function setAim(next: typeof aim) {
    aim = next
    if (next) {
      selected = next.id
      mark.target = next.id
      mark.pending = undefined
      edge = next.edge
    }
    zoom.classList.toggle('aiming', !!next)
    zoom.style.cursor = ''
    for (const row of list.querySelectorAll<HTMLElement>('.song-row')) {
      row.classList.toggle('selected', row.dataset.card === selected)
      row.classList.toggle('target', row.dataset.card === mark.target)
      for (const input of row.querySelectorAll('input')) {
        input.classList.toggle('aimed', !!next && row.dataset.card === next.id && input.dataset.edge === next.edge)
      }
    }
    updateMarking()
    updateTransport()
    redraw()
  }

  // Clic en la onda grande con un cuadro elegido: ese segundo queda en el cuadro y se pasa al que falta.
  function placeAt(seconds: number) {
    const card = cardById(aim?.id)
    if (!aim || !card || adjusting) return
    stopListening(false)
    const complete = !!card.songRange
    const placed = placeEdge({ ...drafts.get(card.id), ...card.songRange }, aim.edge, seconds, duration())
    if (!placed) { say('El final tiene que quedar después del inicio.', true); return }
    const { start, end } = placed.range
    if (start !== undefined && end !== undefined) {
      setRange(card, { start, end })
      say(placed.shortened ? shortenedNotice(card) : `Tramo de ${label(card)}: ${clock(start)} a ${clock(end)}.`)
    } else {
      drafts.set(card.id, placed.range)
      renderList()
      say(`Falta ${start === undefined ? 'el inicio' : 'el final'} del tramo.`)
    }
    // Parado, Espacio suena desde el inicio recién puesto.
    if (aim.edge === 'start' && !source && start !== undefined) offset = start
    // Tramo terminado: suena una vez, tal como va a sonar en la grabación, para saber al tiro si quedó bien. Mover solo
    // el inicio de un tramo ya completo no lo hace sonar: todavía viene el clic del final. Con M tampoco, porque ahí la
    // canción sigue sonando para marcar la tarjeta siguiente.
    const finished = !!card.songRange && (aim.edge === 'end' || !complete)
    setAim(placed.next ? { id: card.id, edge: placed.next } : null)
    if (finished) playRange(card, false)
  }

  function choose(id: string, jump = true) {
    if (aim) setAim(null)
    follow = true
    selected = id
    mark.target = id
    mark.pending = undefined
    const range = cardById(id)?.songRange
    if (range && jump) show(range)
    // Parado, Espacio debe sonar desde el inicio del tramo elegido y no desde la última posición.
    if (range && jump && !source) offset = range.start
    renderList()
    updateMarking()
    updateTransport()
    redraw()
  }

  function show(range: SongRange) {
    const length = range.end - range.start
    if (length > view.span * 0.9) view.span = Math.min(duration(), Math.max(2, length * 1.4))
    if (range.start < view.start || range.end > view.start + view.span) view.start = range.start - (view.span - length) / 2
    clampView()
  }

  function clampView() {
    view = clampSongView(view, duration())
  }

  function zoomBy(factor: number, center = view.start + view.span / 2) {
    const ratio = (center - view.start) / view.span
    view.span *= factor
    clampView()
    view.start = center - ratio * view.span
    clampView()
    redraw()
  }

  function setRange(card: Card, range: SongRange | undefined) {
    if (range) card.songRange = range
    else {
      delete card.songRange
      delete card.audio
    }
    drafts.delete(card.id)
    host.changed()
    renderList()
    updateTransport()
    redraw()
  }

  function moveEdge(card: Card, which: Edge, seconds: number) {
    const range = card.songRange
    if (!range || adjusting) return
    const value = roundTenth(seconds)
    const wanted = which === 'start'
      ? { start: Math.max(0, Math.min(roundTenth(range.end - 0.1), value)), end: range.end }
      : { start: range.start, end: Math.min(songEnd(duration()), Math.max(roundTenth(range.start + 0.1), value)) }
    // Tope de 7 s: el final no pasa de inicio + 7 s y, si el inicio va hacia atrás, el final lo acompaña.
    const { range: next, shortened } = limitRange(wanted)
    if (shortened) say(shortenedNotice(card))
    if (next.start === range.start && next.end === range.end) return
    setRange(card, next)
  }

  function nudge(direction: number) {
    const card = cardById(selected)
    if (card?.songRange) moveEdge(card, edge, card.songRange[edge] + direction * 0.1)
  }

  function pressM() {
    if (adjusting) return
    if (aim) setAim(null)
    follow = true
    const result = pressMark(mark, episode.cards, position(), duration())
    if (result === 'ignored') { say('El final tiene que quedar después del inicio.', true); return }
    say()
    if (result === 'start') selected = mark.target
    else closed()
    renderList()
    updateMarking()
    updateTransport()
    redraw()
  }

  // Tramo cerrado por M o por el tope de 7 s: avisa y pasa la selección a la siguiente tarjeta sin tramo.
  function closed() {
    const done = episode.cards.find((card) => card.songRange && card.id === selected)
    host.changed()
    if (done) say(mark.shortened ? shortenedNotice(done) : `Tramo de ${label(done)}: ${clock(done.songRange!.start)} a ${clock(done.songRange!.end)}.`)
  }

  // Mientras suena con un inicio marcado, al llegar a inicio + 7 s el final se marca solo; la canción sigue.
  function closeAtLimit() {
    if (adjusting || !source || !markAtLimit(mark, episode.cards, position(), duration())) return
    closed()
    renderList()
    updateMarking()
    updateTransport()
  }

  // Escuchar: el WAV tal como va a sonar, con sus fundidos.
  function stopListening(keep: boolean) {
    if (!listen) return
    const { audio, url, timer, id } = listen
    window.clearTimeout(timer)
    audio.pause()
    URL.revokeObjectURL(url)
    listen = null
    now.hidden = true
    if (keep) {
      offset = position()
      choose(id)
    }
    updateTransport()
    redraw()
  }

  function playRange(card: Card, all: boolean) {
    const range = card.songRange
    if (!range || !buffer) return
    stopSong()
    follow = true
    const url = URL.createObjectURL(new Blob([encodeClip(buffer, range.start, range.end, true, gain())], { type: 'audio/wav' }))
    const audio = new Audio(url)
    listen = { audio, url, id: card.id, start: range.start, all }
    selected = card.id
    show(range)
    now.hidden = !all
    now.textContent = `Suena: ${label(card)}${card.kind === 'cover' ? '' : ` — «${card.text.trim()}»`}`
    audio.addEventListener('ended', () => {
      if (listen?.audio !== audio) return
      URL.revokeObjectURL(url)
      const next = all ? targets().slice(targets().indexOf(card) + 1).find((item) => item.songRange) : undefined
      if (!next) { listen = null; now.hidden = true; updateTransport(); redraw(); return }
      listen.timer = window.setTimeout(() => { if (listen?.audio === audio) playRange(next, true) }, 1000)
    })
    void audio.play().catch(() => say('No se pudo escuchar el tramo.', true))
    renderList()
    updateTransport()
  }

  function renderList() {
    const quotes = targets()
    // La lista se crea de nuevo: si el foco estaba en un cuadro, vuelve al mismo cuadro.
    const active = document.activeElement instanceof HTMLInputElement && list.contains(document.activeElement) ? document.activeElement : undefined
    const focused = active && { id: active.closest<HTMLElement>('.song-row')?.dataset.card, edge: active.dataset.edge }
    list.replaceChildren(...quotes.map((card) => {
      const row = document.createElement('li')
      row.className = 'song-row'
      row.dataset.card = card.id
      row.classList.toggle('selected', card.id === selected)
      row.classList.toggle('target', card.id === mark.target)
      const pick = document.createElement('button')
      pick.type = 'button'
      pick.className = 'song-pick'
      const badge = document.createElement('span')
      badge.className = 'song-badge'
      badge.textContent = number(card)
      const name = document.createElement('span')
      name.className = 'song-name'
      // La cita entera, en hasta 3 líneas; si no cabe, el texto completo aparece al pasar el mouse.
      name.textContent = card.kind === 'cover' ? `Portada · ${card.title.trim() || 'sin título'}` : fullText(card)
      name.title = name.textContent
      const empty = document.createElement('span')
      empty.className = 'song-empty'
      empty.textContent = card.songRange ? '' : 'sin tramo'
      pick.append(badge, name, empty)
      pick.addEventListener('click', () => choose(card.id))
      row.append(pick)
      for (const which of ['start', 'end'] as const) {
        const field = document.createElement('label')
        field.className = 'song-second'
        const input = document.createElement('input')
        input.type = 'text'
        input.inputMode = 'decimal'
        input.autocomplete = 'off'
        input.dataset.edge = which
        input.setAttribute('aria-label', `${which === 'start' ? 'Inicio' : 'Final'} en segundos de ${shortName(card)}`)
        input.classList.toggle('aimed', aim?.id === card.id && aim.edge === which)
        const value = card.songRange?.[which] ?? drafts.get(card.id)?.[which]
        input.value = value === undefined ? '' : decimal.format(value)
        input.disabled = adjusting
        input.addEventListener('focus', () => {
          if (aim?.id === card.id && aim.edge === which) return
          if (card.songRange) show(card.songRange)
          say()
          setAim({ id: card.id, edge: which })
        })
        // El cambio llega justo cuando el foco pasa a otro cuadro; se atiende después para no quitarle ese foco.
        input.addEventListener('change', () => { const text = input.value; setTimeout(() => { if (open) typed(card, which, text) }) })
        field.append(input)
        row.append(field)
      }
      // Duración del tramo, junto a Inicio y Final.
      const length = document.createElement('span')
      length.className = 'song-length'
      const lengthValue = document.createElement('span')
      lengthValue.className = 'song-length-value'
      lengthValue.textContent = card.songRange ? `${decimal.format(roundTenth(card.songRange.end - card.songRange.start))} s` : '—'
      length.append(lengthValue)
      row.append(length)
      return row
    }))
    if (focused) list.querySelector<HTMLInputElement>(`[data-card="${focused.id}"] input[data-edge="${focused.edge}"]`)?.focus({ preventScroll: true })
  }

  function typed(card: Card, which: Edge, text: string) {
    if (adjusting) return
    const value = parseSeconds(text)
    if (Number.isNaN(value)) {
      say('Escribe los segundos con una décima como máximo, por ejemplo 83,4.', true)
      renderList()
      return
    }
    const draft = { ...drafts.get(card.id), ...card.songRange, [which]: value }
    // Escrito el inicio, un clic en la onda pone el final; escrito el final, el clic vuelve a mover la reproducción.
    if (aim?.id === card.id && aim.edge === which) setAim(which === 'start' ? { id: card.id, edge: 'end' } : draft.start === undefined ? { id: card.id, edge: 'start' } : null)
    if (draft.start === undefined || draft.end === undefined) {
      drafts.set(card.id, draft)
      say(`Falta ${which === 'start' ? 'el final' : 'el inicio'} del tramo.`)
      return
    }
    if (draft.end <= draft.start || draft.end > songEnd(duration())) {
      say(`El final tiene que quedar después del inicio y antes de ${decimal.format(songEnd(duration()))} s.`, true)
      renderList()
      return
    }
    const { range, shortened } = limitRange({ start: draft.start, end: draft.end })
    say(shortened ? shortenedNotice(card) : '')
    edge = which
    setRange(card, range)
    show(card.songRange!)
  }

  // ——— Dibujo ———
  function sizeCanvas(canvas: HTMLCanvasElement) {
    const ratio = window.devicePixelRatio || 1
    const width = Math.max(1, Math.round(canvas.clientWidth * ratio))
    const height = Math.max(1, Math.round(canvas.clientHeight * ratio))
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width
      canvas.height = height
      return true
    }
    return false
  }

  function peakMax(from: number, to: number) {
    if (!peaks) return 0
    let max = 0
    const end = Math.min(peaks.peaks.length, Math.max(from + 1, to))
    for (let index = Math.max(0, from); index < end; index++) if (peaks.peaks[index]! > max) max = peaks.peaks[index]!
    return max / 255
  }

  function drawPeaks(context2d: CanvasRenderingContext2D, width: number, top: number, height: number, start: number, span: number) {
    if (!peaks) return
    const mid = top + height / 2
    const perPixel = span / width
    for (let x = 0; x < width; x++) {
      const t = start + x * perPixel
      // Con el volumen de la canción aplicado: se ve lo mismo que se oye.
      const value = Math.min(1, peakMax(Math.floor(t * peaks.perSecond), Math.floor((t + perPixel) * peaks.perSecond)) * level())
      const half = Math.max(0.5, value * (height / 2 - 1))
      context2d.fillRect(x, mid - half, 1, half * 2)
    }
  }

  function drawSamples(context2d: CanvasRenderingContext2D, width: number, top: number, height: number, start: number, span: number) {
    if (!buffer) return
    const rate = buffer.sampleRate
    const mid = top + height / 2
    const perPixel = span / width
    for (let x = 0; x < width; x++) {
      const from = Math.max(0, Math.floor((start + x * perPixel) * rate))
      const to = Math.min(buffer.length, Math.max(from + 1, Math.floor((start + (x + 1) * perPixel) * rate)))
      let low = 0
      let high = 0
      for (const data of channels) {
        for (let index = from; index < to; index++) {
          const value = data[index]!
          if (value < low) low = value
          if (value > high) high = value
        }
      }
      const y0 = mid - Math.min(1, high * level()) * (height / 2 - 1)
      const y1 = mid - Math.max(-1, low * level()) * (height / 2 - 1)
      context2d.fillRect(x, y0, 1, Math.max(1, y1 - y0))
    }
  }

  function drawOverview() {
    const resized = sizeCanvas(overview)
    const { width, height } = overview
    if (!overviewCache || resized || overviewCache.width !== width) {
      overviewCache = document.createElement('canvas')
      overviewCache.width = width
      overviewCache.height = height
      const cache = overviewCache.getContext('2d')!
      cache.fillStyle = '#8f887a'
      drawPeaks(cache, width, 2, height - 4, 0, duration())
    }
    const draw = overview.getContext('2d')!
    draw.clearRect(0, 0, width, height)
    draw.fillStyle = '#121311'
    draw.fillRect(0, 0, width, height)
    draw.drawImage(overviewCache, 0, 0)
    const ratio = window.devicePixelRatio || 1
    const scale = width / duration()
    draw.font = `600 ${10 * ratio}px Inter, sans-serif`
    draw.textBaseline = 'top'
    for (const card of targets()) {
      const range = card.songRange
      if (!range) continue
      const x0 = range.start * scale
      const x1 = Math.max(x0 + 2, range.end * scale)
      const chosen = card.id === selected
      draw.fillStyle = `rgb(${ochre} / ${chosen ? 0.55 : 0.32})`
      draw.fillRect(x0, 0, x1 - x0, height)
      draw.fillStyle = `rgb(${ochre})`
      draw.fillRect(x0, 0, chosen ? 2 * ratio : ratio, height)
      draw.fillRect(x1 - (chosen ? 2 * ratio : ratio), 0, chosen ? 2 * ratio : ratio, height)
      draw.fillStyle = '#1d1b16'
      draw.fillRect(x0, 0, draw.measureText(number(card)).width + 6 * ratio, 13 * ratio)
      draw.fillStyle = `rgb(${ochre})`
      draw.fillText(number(card), x0 + 3 * ratio, 2 * ratio)
    }
    draw.strokeStyle = 'rgb(242 237 226 / .7)'
    draw.lineWidth = ratio
    draw.strokeRect(view.start * scale + ratio / 2, ratio / 2, Math.max(2, view.span * scale) - ratio, height - ratio)
    draw.fillStyle = '#f2ede2'
    draw.fillRect(position() * scale - ratio / 2, 0, ratio, height)
  }

  function tickStep(perPixel: number, ratio: number) {
    for (const step of [0.1, 0.2, 0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300]) if (step / perPixel >= 74 * ratio) return step
    return 600
  }

  function drawZoom() {
    const resized = sizeCanvas(zoom)
    const { width, height } = zoom
    const ratio = window.devicePixelRatio || 1
    const ruler = 20 * ratio
    const fine = !!buffer && view.span / width < 1 / peaksPerSecond
    const key = `${view.start}|${view.span}|${width}|${height}|${fine}|${gain()}`
    if (!zoomCache || resized || zoomCache.key !== key) {
      const canvas = zoomCache?.canvas.width === width && zoomCache.canvas.height === height ? zoomCache.canvas : document.createElement('canvas')
      canvas.width = width
      canvas.height = height
      const cache = canvas.getContext('2d')!
      cache.clearRect(0, 0, width, height)
      cache.fillStyle = '#a49c8b'
      if (fine) drawSamples(cache, width, ruler + 4 * ratio, height - ruler - 8 * ratio, view.start, view.span)
      else drawPeaks(cache, width, ruler + 4 * ratio, height - ruler - 8 * ratio, view.start, view.span)
      zoomCache = { canvas, key }
    }
    const draw = zoom.getContext('2d')!
    draw.fillStyle = '#121311'
    draw.fillRect(0, 0, width, height)
    const perPixel = view.span / width
    const x = (seconds: number) => (seconds - view.start) / perPixel
    // Regla de tiempo.
    const step = tickStep(perPixel, ratio)
    draw.fillStyle = '#2a2b27'
    draw.fillRect(0, ruler - ratio, width, ratio)
    draw.font = `500 ${10.5 * ratio}px Inter, sans-serif`
    draw.textBaseline = 'middle'
    for (let tick = Math.ceil(view.start / step) * step; tick <= view.start + view.span; tick += step) {
      const position = Math.round(x(tick))
      draw.fillStyle = '#3a3b35'
      draw.fillRect(position, ruler, ratio, height - ruler)
      draw.fillStyle = '#b8b0a2'
      draw.fillText(step < 1 ? clock(tick) : clock(tick).replace(/,\d$/, ''), position + 4 * ratio, ruler / 2)
    }
    draw.drawImage(zoomCache.canvas, 0, 0)
    // Tramos: franja ocre; el elegido con los bordes más gruesos y su borde activo marcado.
    draw.font = `700 ${11 * ratio}px Inter, sans-serif`
    draw.textBaseline = 'top'
    for (const card of targets()) {
      const range = card.songRange
      if (!range || range.end < view.start || range.start > view.start + view.span) continue
      const chosen = card.id === selected
      const x0 = x(range.start)
      const x1 = x(range.end)
      draw.fillStyle = `rgb(${ochre} / ${chosen ? 0.24 : 0.14})`
      draw.fillRect(x0, ruler, x1 - x0, height - ruler)
      for (const which of ['start', 'end'] as const) {
        const line = chosen ? (which === edge ? 4 : 2.5) * ratio : 1.2 * ratio
        const at = which === 'start' ? x0 : x1
        draw.fillStyle = `rgb(${ochre} / ${chosen ? 1 : 0.8})`
        draw.fillRect(at - line / 2, ruler, line, height - ruler)
        if (chosen) draw.fillRect(at - 5 * ratio, height - 12 * ratio, 10 * ratio, 12 * ratio)
      }
      const tag = card.kind === 'cover' ? 'P' : number(card)
      const tagWidth = draw.measureText(tag).width + 10 * ratio
      draw.fillStyle = `rgb(${ochre})`
      draw.fillRect(Math.max(0, x0), ruler + 4 * ratio, tagWidth, 16 * ratio)
      draw.fillStyle = '#1d1b16'
      draw.fillText(tag, Math.max(0, x0) + 5 * ratio, ruler + 6.5 * ratio)
    }
    // Un tiempo puesto que todavía espera al otro: línea punteada.
    const draft = selected === undefined ? undefined : drafts.get(selected)
    for (const waiting of [mark.pending, draft?.start, draft?.end]) {
      if (waiting === undefined) continue
      draw.strokeStyle = '#f2ede2'
      draw.setLineDash([5 * ratio, 4 * ratio])
      draw.lineWidth = 1.5 * ratio
      draw.beginPath()
      draw.moveTo(x(waiting), ruler)
      draw.lineTo(x(waiting), height)
      draw.stroke()
      draw.setLineDash([])
    }
    draw.fillStyle = '#f2ede2'
    draw.fillRect(x(position()) - ratio, 0, 2 * ratio, height)
  }

  function redraw() {
    if (!open || !peaks) return
    drawOverview()
    drawZoom()
    time.textContent = `${clock(position())} / ${clock(duration())}`
    // Parte visible, para la prueba en la aplicación (estudios/cancion/captura.mjs).
    zoom.dataset.view = `${view.start.toFixed(2)} ${view.span.toFixed(2)}`
  }

  function tick() {
    if (!open) return
    const playing = !!source || !!listen
    if (playing) {
      closeAtLimit()
      const at = position()
      // La vista sigue la reproducción: cuando la línea llega cerca del borde, pasa de página.
      if (follow && !drag && !pan && (at < view.start || at > view.start + view.span * 0.92)) {
        view.start = at - view.span * 0.08
        clampView()
      }
      redraw()
    }
    frame = requestAnimationFrame(tick)
  }

  // ——— Puntero y rueda ———
  function timeAt(event: PointerEvent | WheelEvent) {
    const box = zoom.getBoundingClientRect()
    return view.start + ((event.clientX - box.left) / box.width) * view.span
  }

  function edgeAt(event: PointerEvent): { id: string; edge: Edge } | undefined {
    const box = zoom.getBoundingClientRect()
    const perPixel = view.span / box.width
    let best: { id: string; edge: Edge; distance: number } | undefined
    for (const card of targets()) {
      const range = card.songRange
      if (!range) continue
      for (const which of ['start', 'end'] as const) {
        const distance = Math.abs((range[which] - view.start) / perPixel - (event.clientX - box.left)) - (card.id === selected ? 2 : 0)
        if (distance <= 7 && (!best || distance < best.distance)) best = { id: card.id, edge: which, distance }
      }
    }
    return best
  }

  // Clic sin movimiento: lo de siempre. Apretar y arrastrar (4 px o más): corre la vista como un mapa.
  function startPan(target: HTMLCanvasElement, event: PointerEvent, scale: number, click: () => void) {
    pan = { x: event.clientX, y: event.clientY, view: { ...view }, moved: false, click, scale }
    target.setPointerCapture(event.pointerId)
  }

  function movePan(target: HTMLCanvasElement, event: PointerEvent) {
    if (!pan) return false
    const dx = event.clientX - pan.x
    if (!pan.moved && !isDrag(dx, event.clientY - pan.y)) return true
    if (!pan.moved) {
      pan.moved = true
      follow = false
    }
    target.style.cursor = 'grabbing'
    view = panView(pan.view, dx * pan.scale, duration())
    redraw()
    return true
  }

  function endPan(target: HTMLCanvasElement, apply: boolean) {
    const ended = pan
    pan = null
    if (ended && !ended.moved && apply) ended.click()
    target.style.cursor = ''
  }

  zoom.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return
    const near = adjusting ? undefined : edgeAt(event)
    // Con un cuadro elegido solo se arrastran los bordes de su tarjeta: los tramos van pegados y el clic es para marcar.
    const hit = aim && near?.id !== aim.id ? undefined : near
    if (hit) {
      drag = { ...hit, moved: false, x: event.clientX }
      edge = hit.edge
      if (selected !== hit.id) choose(hit.id, false)
      zoom.setPointerCapture(event.pointerId)
      updateTransport()
      redraw()
      return
    }
    const at = timeAt(event)
    // En la onda grande, arrastrar a la derecha muestra lo anterior: el contenido sigue a la mano.
    startPan(zoom, event, -view.span / zoom.getBoundingClientRect().width, () => {
      if (aim) { placeAt(at); return }
      const inside = targets().find((card) => card.songRange && at >= card.songRange.start && at <= card.songRange.end && card.id !== selected) ??
        targets().find((card) => card.songRange && at >= card.songRange.start && at <= card.songRange.end)
      if (inside && inside.id !== selected) choose(inside.id, false)
      else seek(at)
    })
    zoom.style.cursor = 'grabbing'
  })
  zoom.addEventListener('pointermove', (event) => {
    if (movePan(zoom, event)) return
    const hit = drag ?? (adjusting ? undefined : edgeAt(event))
    zoom.style.cursor = hit && (!aim || hit.id === aim.id) ? 'ew-resize' : ''
    if (!drag) return
    if (aim && !drag.moved && !isDrag(event.clientX - drag.x)) return
    const card = cardById(drag.id)
    if (!card?.songRange) return
    drag.moved = true
    moveEdge(card, drag.edge, timeAt(event))
  })
  zoom.addEventListener('pointerup', (event) => {
    const still = aim && drag && !drag.moved
    drag = null
    if (still) placeAt(timeAt(event))
    endPan(zoom, true)
  })
  zoom.addEventListener('pointercancel', () => { drag = null; endPan(zoom, false) })
  zoom.addEventListener('wheel', (event) => {
    event.preventDefault()
    if (event.shiftKey || Math.abs(event.deltaX) > Math.abs(event.deltaY)) {
      view.start += ((event.shiftKey ? event.deltaY : event.deltaX) / zoom.clientWidth) * view.span
      clampView()
      redraw()
    } else zoomBy(Math.exp(event.deltaY * 0.0015), timeAt(event))
  }, { passive: false })

  function overviewAt(event: PointerEvent) {
    const box = overview.getBoundingClientRect()
    return { box, at: ((event.clientX - box.left) / box.width) * duration() }
  }

  function overviewClick(at: number, box: DOMRect) {
    // Con un cuadro elegido, la onda chica solo lleva la vista: es muy gruesa para marcar una décima.
    if (aim) { view.start = at - view.span / 2; clampView(); redraw(); return }
    const tolerance = (3 / box.width) * duration()
    const hit = targets().find((card) => card.songRange && at >= card.songRange.start - tolerance && at <= card.songRange.end + tolerance)
    if (hit) choose(hit.id)
    else {
      seek(at)
      if (at < view.start || at > view.start + view.span) { view.start = at - view.span / 2; clampView(); redraw() }
    }
  }

  // En la onda chica se arrastra el recuadro de la parte visible; la onda grande lo sigue en vivo.
  const insideView = (at: number, box: DOMRect) => {
    const tolerance = (3 / box.width) * duration()
    return at >= view.start - tolerance && at <= view.start + view.span + tolerance
  }
  overview.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return
    const { box, at } = overviewAt(event)
    if (!insideView(at, box)) { overviewClick(at, box); return }
    startPan(overview, event, duration() / box.width, () => overviewClick(at, box))
    overview.style.cursor = 'grabbing'
  })
  overview.addEventListener('pointermove', (event) => {
    if (movePan(overview, event)) return
    const { box, at } = overviewAt(event)
    overview.style.cursor = insideView(at, box) ? 'grab' : 'pointer'
  })
  overview.addEventListener('pointerup', () => endPan(overview, true))
  overview.addEventListener('pointercancel', () => endPan(overview, false))

  // ——— Volumen de la canción: uno solo para todo el episodio ———
  function updateGain() {
    get('song-gain').textContent = gainLabel(gain())
    get('song-clip-warning').classList.toggle('shown', saturates(peak, gain()))
    updateTransport()
  }

  function setGain(value: number) {
    const next = clampGain(value)
    if (next === gain()) return
    if (next === 0) delete song.gain
    else song.gain = next
    if (output) output.gain.value = level()
    overviewCache = null
    zoomCache = null
    host.changed()
    updateGain()
    redraw()
    // Cada clic en − o + no regenera todo: espera a que se deje de cambiar.
    window.clearTimeout(adjustTimer)
    adjustTimer = window.setTimeout(() => void adjust(), 600)
  }

  // Cambiar el volumen regenera los WAV de todos los tramos; mientras tanto no se marca ni se mueven bordes.
  async function adjust() {
    adjustTimer = 0
    if (adjusting) { adjustAgain = true; return }
    if (!targets().some((card) => card.songRange)) return
    adjusting = true
    renderList()
    updateTransport()
    try {
      do {
        adjustAgain = false
        await host.regenerate((current, total) => { if (open) say(`Ajustando volumen: ${current} de ${total}`) })
      } while (adjustAgain)
      if (open) say(`Los tramos ya suenan con el volumen de la canción en ${gainLabel(gain())}.`)
    } catch (error) {
      if (open) say((error as Error).message, true)
    } finally {
      adjusting = false
      adjustAgain = false
      if (open) { renderList(); updateTransport() }
    }
  }

  // ——— Pegar tiempos (encargo 9) ———
  // Un cuadro aparte, encima del panel, con el texto pegado. El análisis (song-times.ts) corre con cada cambio y el
  // cuadro muestra antes de aplicar cuántos tramos reconoció, cuáles reemplazan uno existente y cuáles se acortan
  // a 7 s, o cada error con su línea. Con algún error, «Aplicar» queda apagado y el texto se conserva para corregirlo.
  function analyzeTimes(): PastedTimes {
    return parsePastedTimes(timesText.value, episode.cards, duration())
  }

  function showTimes() {
    const parsed = analyzeTimes()
    const rows: HTMLElement[] = []
    const line = (text: string, error = false) => {
      const item = document.createElement('li')
      item.textContent = text
      item.classList.toggle('error', error)
      rows.push(item)
    }
    if (parsed.errors.length) {
      line(parsed.errors.length === 1 ? 'Hay un error; corrígelo para aplicar:' : `Hay ${parsed.errors.length} errores; corrígelos para aplicar:`, true)
      for (const error of parsed.errors) line(`Línea ${error.line}: ${error.message}`, true)
    } else if (parsed.ranges.length) for (const text of pastedSummary(parsed)) line(text)
    else line('Pega una línea por tarjeta: P o el número de la cita, el inicio y el final.')
    const list = document.createElement('ul')
    list.append(...rows)
    timesResult.replaceChildren(list)
    timesApply.disabled = adjusting || parsed.errors.length > 0 || parsed.ranges.length === 0
  }

  function openTimes() {
    if (adjusting || timesDialog.open) return
    // Pegar tiempos no marca con M: se olvida un inicio a medio marcar y se para lo que suena.
    stopListening(false)
    stopSong()
    mark.pending = undefined
    setAim(null)
    timesDialog.showModal()
    showTimes()
    timesText.focus()
  }

  // Pone todos los tramos de una vez; las tarjetas que no están en la lista conservan el suyo. Los WAV se generan
  // por el camino de siempre (al cerrar el panel, al guardar o al grabar), nunca se guarda uno que no corresponda.
  function applyTimes() {
    const parsed = analyzeTimes()
    if (adjusting || parsed.errors.length || !parsed.ranges.length) { showTimes(); return }
    const changed = applyPastedTimes(episode.cards, parsed)
    for (const card of changed) drafts.delete(card.id)
    if (changed.length) host.changed()
    timesText.value = ''
    timesDialog.close()
    const shortened = parsed.ranges.filter((item) => item.shortened).length
    say(!changed.length ? 'Los tramos pegados ya estaban así; no cambió nada.'
      : `${changed.length === 1 ? 'Se puso 1 tramo' : `Se pusieron ${changed.length} tramos`} desde los tiempos pegados${shortened ? `, ${shortened === 1 ? 'uno acortado' : `${shortened} acortados`} a ${maxRangeSeconds} s` : ''}.`)
    mark.target = nextUnmarked(episode.cards)
    selected = changed[0]?.id ?? selected
    const first = cardById(selected)?.songRange
    if (first) show(first)
    renderList()
    updateMarking()
    updateTransport()
    redraw()
  }

  timesText.addEventListener('input', showTimes)
  // Cancelar o Esc cierran solo este cuadro, sin cambiar nada: el panel sigue abierto y el texto queda escrito.
  timesDialog.addEventListener('close', () => { if (open) zoom.focus() })
  get('song-times-cancel').addEventListener('click', () => timesDialog.close())
  timesApply.addEventListener('click', applyTimes)

  // ——— Teclado: con el foco en el panel, fuera de los campos de texto ———
  // El panel es modal: mientras está abierto, todo el teclado es suyo aunque el foco quede en el fondo del diálogo.
  // Con el cuadro «Pegar tiempos» abierto, M, Espacio y las flechas escriben en el texto y no tocan la canción.
  document.addEventListener('keydown', (event) => {
    // Esc suelta el cuadro elegido; otro Esc cierra el panel. Va aquí y no en «cancel» porque Chromium no siempre deja
    // detener ese evento: en la prueba, el segundo Esc cerraba el panel con un cuadro elegido.
    if (open && aim && event.key === 'Escape' && !timesDialog.open && !listen?.all) {
      event.preventDefault()
      say()
      zoom.focus()
      setAim(null)
      return
    }
    const typing = event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement || timesDialog.open
    if (!open || typing || event.ctrlKey || event.metaKey || event.altKey) return
    if (event.key === 'm' || event.key === 'M') { event.preventDefault(); if (!event.repeat) pressM() }
    else if (event.key === ' ') { event.preventDefault(); if (!event.repeat) togglePlay() }
    else if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') { event.preventDefault(); nudge(event.key === 'ArrowLeft' ? -1 : 1) }
    else if (event.key === '+' || event.key === '=') { event.preventDefault(); zoomBy(0.5) }
    else if (event.key === '-' || event.key === '_') { event.preventDefault(); zoomBy(2) }
  })
  // Espacio no debe además pulsar el botón que tenga el foco.
  document.addEventListener('keyup', (event) => {
    if (open && !timesDialog.open && event.key === ' ' && !(event.target instanceof HTMLInputElement)) event.preventDefault()
  })
  dialog.addEventListener('cancel', (event) => {
    if (listen?.all) {
      event.preventDefault()
      stopListening(true)
    }
  })
  dialog.addEventListener('close', () => {
    open = false
    aim = null
    zoom.classList.remove('aiming')
    // Si quedaba un cambio de volumen por aplicar, los WAV se generan al cerrar, como cualquier otro cambio.
    window.clearTimeout(adjustTimer)
    adjustTimer = 0
    pan = null
    cancelAnimationFrame(frame)
    stopListening(false)
    stopSong()
    void context?.suspend()
    host.closed(selected)
  })

  const click = (id: string, work: () => void) => get(id).addEventListener('click', work)
  click('song-close', () => dialog.close())
  click('song-play', togglePlay)
  click('song-gain-down', () => setGain(gain() - 1))
  click('song-gain-up', () => setGain(gain() + 1))
  click('song-level', () => {
    const next = levelGain(peak)
    if (next === gain()) say(`La canción ya está nivelada en ${gainLabel(next)}.`)
    else setGain(next)
  })
  click('song-paste', openTimes)
  click('song-zoom-in', () => zoomBy(0.5))
  click('song-zoom-out', () => zoomBy(2))
  click('song-edge-start', () => { edge = 'start'; updateTransport(); redraw() })
  click('song-edge-end', () => { edge = 'end'; updateTransport(); redraw() })
  click('song-nudge-back', () => nudge(-1))
  click('song-nudge-forward', () => nudge(1))
  click('song-listen', () => {
    if (listen) { stopListening(true); return }
    const card = cardById(selected)
    if (card) playRange(card, false)
  })
  click('song-listen-all', () => {
    if (listen?.all) { stopListening(true); return }
    const first = targets().find((card) => card.songRange)
    if (first) playRange(first, true)
  })
  click('song-remove', () => {
    const card = cardById(selected)
    if (!card?.songRange) return
    setRange(card, undefined)
    mark.target = card.id
    mark.pending = undefined
    updateMarking()
    say(`Tramo quitado de ${label(card)}.`)
  })
  new ResizeObserver(() => { overviewCache = null; redraw() }).observe(zoom)

  async function openPanel(current: Episode, cardId?: string) {
    episode = current
    song = current.song!
    stopListening(false)
    source = null
    offset = 0
    buffer = null
    channels = []
    peaks = null
    overviewCache = null
    zoomCache = null
    drafts.clear()
    if (song !== lastTimesSong) timesText.value = ''
    lastTimesSong = song
    edge = 'start'
    follow = true
    pan = null
    peak = 0
    mark.pending = undefined
    mark.target = cardId ?? nextUnmarked(current.cards)
    selected = cardId ?? mark.target
    get('song-panel-name').textContent = `${song.asset.name} · ${clock(song.duration)}`
    view = { start: 0, span: Math.min(song.duration, 30) }
    say()
    now.hidden = true
    open = true
    dialog.showModal()
    updateGain()
    renderList()
    updateMarking()
    updateTransport()
    const range = cardById(selected)?.songRange
    if (range) show(range)
    const songBuffer = loadSong(current.id, song.asset)
    try {
      if (song.peaks) {
        const response = await fetch(`/peaks/${current.id}/${song.peaks}`)
        if (response.ok) peaks = decodePeaks(await response.arrayBuffer())
      }
    } catch {
      peaks = null
    }
    if (!peaks) {
      const ready = await songBuffer
      const list = Array.from({ length: ready.numberOfChannels }, (_, index) => ready.getChannelData(index))
      peaks = { perSecond: peaksPerSecond, duration: ready.duration, peaks: computePeaks(list, ready.sampleRate) }
    }
    // El pico para «Nivelar» y para el aviso de saturación sale de la forma de onda: no hace falta decodificar.
    peak = peakLevel(peaks.peaks)
    updateGain()
    redraw()
    zoom.focus()
    frame = requestAnimationFrame(tick)
    try {
      const ready = await songBuffer
      if (!open || song !== current.song) return
      buffer = ready
      channels = Array.from({ length: ready.numberOfChannels }, (_, index) => ready.getChannelData(index))
      zoomCache = null
      updateTransport()
      redraw()
    } catch {
      say('No se pudo abrir la canción para escucharla. Prueba con otro archivo.', true)
    }
  }

  return { open: openPanel, get isOpen() { return open } }
}
