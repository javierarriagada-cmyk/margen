// Panel «Canción del episodio» (encargo 5): dos ondas, la lista de tarjetas y el marcado con la tecla M.
// Dibuja desde la forma de onda guardada; la canción se decodifica una sola vez por sesión para sonar y para
// generar los WAV de los tramos.
import { parseSeconds } from './audio-editor.js'
import { computePeaks, decodePeaks, encodePeaks, nextUnmarked, peaksPerSecond, pressMark, roundTenth, songEnd, songTargets } from './song.js'
import type { MarkState } from './song.js'
import { encodeClip } from './wav.js'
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
    timing: { decode: decodedAt - began, peaks: done - decodedAt },
  }
}

// El WAV de un tramo, con sus fundidos: lo que suena en la grabación.
export async function songClip(episodeId: string, song: EpisodeSong, range: SongRange) {
  return encodeClip(await loadSong(episodeId, song.asset), range.start, range.end, true)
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

  let episode: Episode
  let song: EpisodeSong
  let peaks: Peaks | null = null
  let buffer: AudioBuffer | null = null
  let channels: Float32Array[] = []
  let context: AudioContext | null = null
  let source: AudioBufferSourceNode | null = null
  let startedAt = 0
  let offset = 0
  let view = { start: 0, span: 30 }
  let selected: string | undefined
  let edge: Edge = 'start'
  const mark: MarkState = {}
  const drafts = new Map<string, Partial<SongRange>>()
  let drag: { id: string; edge: Edge; moved: boolean } | null = null
  let listen: { audio: HTMLAudioElement; url: string; id: string; start: number; all: boolean; timer?: number } | null = null
  let frame = 0
  let open = false
  let overviewCache: HTMLCanvasElement | null = null
  let zoomCache: { canvas: HTMLCanvasElement; key: string } | null = null

  const duration = () => peaks?.duration ?? song.duration
  const targets = () => songTargets(episode.cards)
  const cardById = (id?: string) => episode.cards.find((card) => card.id === id)
  const number = (card: Card) => card.kind === 'cover' ? 'P' : String(targets().filter((item) => item.kind === 'quote').indexOf(card) + 1)
  const label = (card: Card) => card.kind === 'cover' ? 'Portada' : `cita ${number(card)} · ${firstWords(card.text) || 'sin texto'}`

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
    const node = context.createBufferSource()
    node.buffer = buffer
    node.connect(context.destination)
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
      get<HTMLButtonElement>(id).disabled = !card?.songRange || (id === 'song-listen' && !buffer)
    }
    get<HTMLButtonElement>('song-listen-all').disabled = !buffer || !targets().some((item) => item.songRange)
    get<HTMLButtonElement>('song-listen-all').textContent = listen?.all ? 'Detener' : 'Escuchar todos seguidos'
    get<HTMLButtonElement>('song-listen').textContent = listen && !listen.all ? 'Detener' : 'Escuchar tramo'
    get('song-edge-start').setAttribute('aria-pressed', String(edge === 'start'))
    get('song-edge-end').setAttribute('aria-pressed', String(edge === 'end'))
  }

  function updateMarking() {
    const target = cardById(mark.target)
    if (!target) marking.textContent = 'Todas las tarjetas tienen tramo. Elige una en la lista para rehacerla.'
    else marking.textContent = `Marcando: ${label(target)}${mark.pending === undefined ? '' : ` · inicio en ${clock(mark.pending)}, M otra vez para el final`}`
  }

  function choose(id: string, jump = true) {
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
    view.span = Math.max(2, Math.min(duration(), view.span))
    view.start = Math.max(0, Math.min(duration() - view.span, view.start))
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
    if (!range) return
    const value = roundTenth(seconds)
    const next = which === 'start'
      ? { start: Math.max(0, Math.min(roundTenth(range.end - 0.1), value)), end: range.end }
      : { start: range.start, end: Math.min(songEnd(duration()), Math.max(roundTenth(range.start + 0.1), value)) }
    if (next.start === range.start && next.end === range.end) return
    setRange(card, next)
  }

  function nudge(direction: number) {
    const card = cardById(selected)
    if (card?.songRange) moveEdge(card, edge, card.songRange[edge] + direction * 0.1)
  }

  function pressM() {
    const result = pressMark(mark, episode.cards, position(), duration())
    if (result === 'ignored') { say('El final tiene que quedar después del inicio.', true); return }
    say()
    if (result === 'start') selected = mark.target
    else {
      const done = episode.cards.find((card) => card.songRange && card.id === selected)
      host.changed()
      if (done) say(`Tramo de ${label(done)}: ${clock(done.songRange!.start)} a ${clock(done.songRange!.end)}.`)
    }
    renderList()
    updateMarking()
    updateTransport()
    redraw()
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
    const url = URL.createObjectURL(new Blob([encodeClip(buffer, range.start, range.end, true)], { type: 'audio/wav' }))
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
    list.replaceChildren(...quotes.map((card) => {
      const row = document.createElement('li')
      row.className = 'song-row'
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
      name.textContent = card.kind === 'cover' ? `Portada · ${firstWords(card.title, 8) || 'sin título'}` : firstWords(card.text, 12) || 'Cita sin texto'
      const empty = document.createElement('span')
      empty.className = 'song-empty'
      empty.textContent = card.songRange ? '' : 'sin tramo'
      pick.append(badge, name, empty)
      pick.addEventListener('click', () => choose(card.id))
      row.append(pick)
      for (const which of ['start', 'end'] as const) {
        const field = document.createElement('label')
        field.className = 'song-second'
        const caption = document.createElement('span')
        caption.textContent = which === 'start' ? 'Inicio (s)' : 'Final (s)'
        const input = document.createElement('input')
        input.type = 'text'
        input.inputMode = 'decimal'
        input.autocomplete = 'off'
        input.dataset.edge = which
        const value = card.songRange?.[which] ?? drafts.get(card.id)?.[which]
        input.value = value === undefined ? '' : decimal.format(value)
        input.addEventListener('focus', () => { if (selected !== card.id) { selected = card.id; mark.target = card.id; mark.pending = undefined; edge = which; updateMarking(); updateTransport(); redraw() } })
        input.addEventListener('change', () => typed(card, which, input.value))
        field.append(caption, input)
        row.append(field)
      }
      return row
    }))
  }

  function typed(card: Card, which: Edge, text: string) {
    const value = parseSeconds(text)
    if (Number.isNaN(value)) {
      say('Escribe los segundos con una décima como máximo, por ejemplo 83,4.', true)
      renderList()
      return
    }
    const draft = { ...drafts.get(card.id), ...card.songRange, [which]: value }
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
    say()
    edge = which
    setRange(card, { start: draft.start, end: draft.end })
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
      const value = peakMax(Math.floor(t * peaks.perSecond), Math.floor((t + perPixel) * peaks.perSecond))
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
      const y0 = mid - high * (height / 2 - 1)
      const y1 = mid - low * (height / 2 - 1)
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
    const key = `${view.start}|${view.span}|${width}|${height}|${fine}`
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
    if (mark.pending !== undefined) {
      draw.strokeStyle = '#f2ede2'
      draw.setLineDash([5 * ratio, 4 * ratio])
      draw.lineWidth = 1.5 * ratio
      draw.beginPath()
      draw.moveTo(x(mark.pending), ruler)
      draw.lineTo(x(mark.pending), height)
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
  }

  function tick() {
    if (!open) return
    const playing = !!source || !!listen
    if (playing) {
      const at = position()
      // La vista sigue la reproducción: cuando la línea llega cerca del borde, pasa de página.
      if (!drag && (at < view.start || at > view.start + view.span * 0.92)) {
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

  zoom.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return
    const hit = edgeAt(event)
    if (hit) {
      drag = { ...hit, moved: false }
      edge = hit.edge
      if (selected !== hit.id) choose(hit.id, false)
      zoom.setPointerCapture(event.pointerId)
      updateTransport()
      redraw()
      return
    }
    const at = timeAt(event)
    const inside = targets().find((card) => card.songRange && at >= card.songRange.start && at <= card.songRange.end && card.id !== selected) ??
      targets().find((card) => card.songRange && at >= card.songRange.start && at <= card.songRange.end)
    if (inside && inside.id !== selected) choose(inside.id, false)
    else seek(at)
  })
  zoom.addEventListener('pointermove', (event) => {
    const hit = drag ?? edgeAt(event)
    zoom.style.cursor = hit ? 'ew-resize' : 'pointer'
    if (!drag) return
    const card = cardById(drag.id)
    if (!card?.songRange) return
    drag.moved = true
    moveEdge(card, drag.edge, timeAt(event))
  })
  const endDrag = () => { drag = null }
  zoom.addEventListener('pointerup', endDrag)
  zoom.addEventListener('pointercancel', endDrag)
  zoom.addEventListener('wheel', (event) => {
    event.preventDefault()
    if (event.shiftKey || Math.abs(event.deltaX) > Math.abs(event.deltaY)) {
      view.start += ((event.shiftKey ? event.deltaY : event.deltaX) / zoom.clientWidth) * view.span
      clampView()
      redraw()
    } else zoomBy(Math.exp(event.deltaY * 0.0015), timeAt(event))
  }, { passive: false })

  overview.addEventListener('pointerdown', (event) => {
    const box = overview.getBoundingClientRect()
    const at = ((event.clientX - box.left) / box.width) * duration()
    const tolerance = (3 / box.width) * duration()
    const hit = targets().find((card) => card.songRange && at >= card.songRange.start - tolerance && at <= card.songRange.end + tolerance)
    if (hit) choose(hit.id)
    else {
      seek(at)
      if (at < view.start || at > view.start + view.span) { view.start = at - view.span / 2; clampView(); redraw() }
    }
  })

  // ——— Teclado: con el foco en el panel, fuera de los campos de texto ———
  // El panel es modal: mientras está abierto, todo el teclado es suyo aunque el foco quede en el fondo del diálogo.
  document.addEventListener('keydown', (event) => {
    const typing = event.target instanceof HTMLInputElement
    if (!open || typing || event.ctrlKey || event.metaKey || event.altKey) return
    if (event.key === 'm' || event.key === 'M') { event.preventDefault(); if (!event.repeat) pressM() }
    else if (event.key === ' ') { event.preventDefault(); if (!event.repeat) togglePlay() }
    else if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') { event.preventDefault(); nudge(event.key === 'ArrowLeft' ? -1 : 1) }
    else if (event.key === '+' || event.key === '=') { event.preventDefault(); zoomBy(0.5) }
    else if (event.key === '-' || event.key === '_') { event.preventDefault(); zoomBy(2) }
  })
  // Espacio no debe además pulsar el botón que tenga el foco.
  document.addEventListener('keyup', (event) => {
    if (open && event.key === ' ' && !(event.target instanceof HTMLInputElement)) event.preventDefault()
  })
  dialog.addEventListener('cancel', (event) => {
    if (listen?.all) {
      event.preventDefault()
      stopListening(true)
    }
  })
  dialog.addEventListener('close', () => {
    open = false
    cancelAnimationFrame(frame)
    stopListening(false)
    stopSong()
    void context?.suspend()
    host.closed(selected)
  })

  const click = (id: string, work: () => void) => get(id).addEventListener('click', work)
  click('song-close', () => dialog.close())
  click('song-play', togglePlay)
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
    edge = 'start'
    mark.pending = undefined
    mark.target = cardId ?? nextUnmarked(current.cards)
    selected = cardId ?? mark.target
    get('song-panel-name').textContent = `${song.asset.name} · ${clock(song.duration)}`
    view = { start: 0, span: Math.min(song.duration, 30) }
    say()
    now.hidden = true
    open = true
    dialog.showModal()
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
