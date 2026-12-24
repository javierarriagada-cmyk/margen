// Lógica de los tramos de la canción del episodio (encargo 5). No toca el DOM ni el disco: la usan el editor, el
// panel de la canción, el almacén y las pruebas.
import type { AudioAsset, Card, Episode, EpisodeSong, SongRange } from './model.js'

// Fundidos de todo tramo de canción: entrada corta para que no suene un clic y salida larga para que la frase se
// apague. En un tramo de menos de 3 s la salida es la cuarta parte del tramo.
export const fadeIn = 0.06
export const fadeOut = 0.8
export const shortRange = 3
// Al marcar el inicio, la mano llega tarde: el inicio queda 0,3 s antes de la pulsación.
export const handDelay = 0.3
// Encargo 7, por derechos de autor: ningún tramo de la canción dura más de 7 s (11 hasta el 18-12-2026, cuando un video
// con tramos de hasta 11 s quedó restringido en Rusia; 9 hasta el 21-12-2026). Si el párrafo es más largo, el
// inicio se queda donde está y el final pasa a ser inicio + 7 s. Lo usan M, el corte automático mientras suena,
// los bordes, los segundos escritos y la validación al guardar.
export const maxRangeSeconds = 7
// Valores de la forma de la onda por segundo de canción (3000 por minuto).
export const peaksPerSecond = 50

export function roundTenth(seconds: number) {
  return Math.round(seconds * 10) / 10
}

export function isTenth(seconds: number) {
  return Number.isFinite(seconds) && Math.abs(seconds * 10 - Math.round(seconds * 10)) < 1e-6
}

// Inicio marcado con la tecla M: 0,3 s antes de la pulsación, nunca antes del comienzo.
export function compensate(pressed: number) {
  return Math.max(0, roundTenth(pressed - handDelay))
}

// Final más lejano que admite una canción: su duración redondeada hacia arriba a la décima.
export function songEnd(duration: number) {
  return Math.ceil(roundTenth(duration * 1000) / 100) / 10
}

export function fadeLengths(length: number) {
  return { in: Math.min(fadeIn, length / 4), out: length < shortRange ? length / 4 : fadeOut }
}

// Final más lejano que admite un tramo que empieza en start.
export function rangeLimit(start: number) {
  return roundTenth(start + maxRangeSeconds)
}

// Tramo con el tope de 7 s: si pasa, el final queda en inicio + 7 s (también cuando se movió el inicio hacia atrás).
export function limitRange(range: SongRange): { range: SongRange; shortened: boolean } {
  const end = Math.min(range.end, rangeLimit(range.start))
  return end < range.end ? { range: { start: range.start, end }, shortened: true } : { range, shortened: false }
}

// Un episodio guardado con un tope más alto (11 s hasta el 18-12-2026, 9 s hasta el 21-12-2026) se abre con sus tramos
// largos acortados a inicio + 7 s, en vez de quedar ilegible. Devuelve las tarjetas acortadas: su WAV todavía es el
// largo y el editor lo vuelve a generar antes de guardar o grabar.
export function shortenLongRanges(cards: unknown): Card[] {
  if (!Array.isArray(cards)) return []
  const shortened: Card[] = []
  for (const card of cards as Card[]) {
    const range = card?.songRange
    if (!range || typeof range !== 'object' || !Number.isFinite(range.start) || !Number.isFinite(range.end)) continue
    const limited = limitRange(range)
    if (!limited.shortened) continue
    card.songRange = limited.range
    shortened.push(card)
  }
  return shortened
}

export function validSongRange(range: SongRange | undefined, duration: number) {
  return Boolean(range) && typeof range === 'object' && isTenth(range!.start) && isTenth(range!.end) &&
    range!.start >= 0 && range!.end > range!.start && Number.isFinite(duration) && range!.end <= songEnd(duration) + 1e-9 &&
    range!.end - range!.start <= maxRangeSeconds + 1e-9
}

export function songTargets(cards: Card[]) {
  return cards.filter((card) => card.kind === 'cover' || card.kind === 'quote')
}

// Siguiente tarjeta sin tramo, empezando después de afterId (o desde la portada) y dando la vuelta al final.
export function nextUnmarked(cards: Card[], afterId?: string) {
  const targets = songTargets(cards)
  const from = afterId === undefined ? 0 : targets.findIndex((card) => card.id === afterId) + 1
  for (let step = 0; step < targets.length; step++) {
    const card = targets[(from + step) % targets.length]!
    if (!card.songRange && card.id !== afterId) return card.id
  }
  return undefined
}

// shortened dice si el último final marcado se cortó a inicio + 7 s.
export type MarkState = { target?: string; pending?: number; shortened?: boolean }
export type MarkResult = 'start' | 'end' | 'ignored'

// Una pulsación de M: la primera fija el inicio (compensado), la segunda el final y pasa a la siguiente tarjeta sin
// tramo. Devuelve qué marcó; si el final no queda después del inicio, no cambia nada.
export function pressMark(state: MarkState, cards: Card[], pressed: number, duration: number): MarkResult {
  const card = cards.find((item) => item.id === state.target)
  if (!card || (card.kind !== 'cover' && card.kind !== 'quote')) return 'ignored'
  if (state.pending === undefined) {
    state.pending = Math.min(compensate(pressed), Math.max(0, songEnd(duration) - 0.1))
    return 'start'
  }
  const end = Math.min(songEnd(duration), roundTenth(pressed), rangeLimit(state.pending))
  if (end <= state.pending) return 'ignored'
  state.shortened = roundTenth(pressed) > end && end === rangeLimit(state.pending)
  card.songRange = { start: state.pending, end }
  state.pending = undefined
  state.target = nextUnmarked(cards, card.id)
  return 'end'
}

// Mientras suena después de la primera M: al llegar a inicio + 7 s sin segunda M, el final se marca solo ahí y se
// pasa a la tarjeta siguiente, igual que con la segunda M. Devuelve si cerró el tramo.
export function markAtLimit(state: MarkState, cards: Card[], position: number, duration: number) {
  if (state.pending === undefined) return false
  const limit = rangeLimit(state.pending)
  if (position < limit - 1e-6 || limit > songEnd(duration)) return false
  if (pressMark(state, cards, limit, duration) !== 'end') return false
  state.shortened = true
  return true
}

// ——— Clic en el sonido con el cuadro Inicio o Final elegido ———

// Lo que lleva la tarjeta: un tramo completo, o solo uno de sus dos tiempos mientras falta el otro.
export type PartialRange = { start?: number; end?: number }
export type Placed = { range: PartialRange; next?: 'start' | 'end'; shortened: boolean }

// Pone en which el segundo donde se hizo clic. El clic es exacto: no lleva la compensación de la mano de la tecla M.
// next dice qué cuadro sigue: después del inicio, el final; después del final, ninguno (o el inicio, si faltaba).
// Un inicio puesto más allá del final se lleva el tramo entero, con su mismo largo, para no dejarlo al revés.
// Devuelve undefined si el final no queda después del inicio: ahí no cambia nada.
export function placeEdge(current: PartialRange, which: 'start' | 'end', seconds: number, duration: number): Placed | undefined {
  const last = songEnd(duration)
  const { start, end } = current
  if (which === 'end') {
    const at = Math.max(0.1, Math.min(last, roundTenth(seconds)))
    if (start === undefined) return { range: { end: at }, next: 'start', shortened: false }
    if (at <= start) return undefined
    return limitRange({ start, end: at })
  }
  const at = Math.max(0, Math.min(roundTenth(last - 0.1), roundTenth(seconds)))
  if (end === undefined) return { range: { start: at }, next: 'end', shortened: false }
  if (at < end) return { ...limitRange({ start: at, end }), next: 'end' }
  if (start === undefined) return { range: { start: at }, next: 'end', shortened: false }
  return { range: { start: at, end: Math.min(last, roundTenth(at + end - start)) }, next: 'end', shortened: false }
}

export function rangeKey(range: SongRange) {
  return `${range.start.toFixed(1)}-${range.end.toFixed(1)}`
}

// Forma de la onda: el máximo absoluto de cada bloque, de 0 a 255, mezclando los canales.
export function computePeaks(channels: Float32Array[], sampleRate: number, perSecond = peaksPerSecond) {
  const length = channels[0]?.length ?? 0
  const block = sampleRate / perSecond
  const count = Math.max(1, Math.ceil(length / block))
  const peaks = new Uint8Array(count)
  for (let index = 0; index < count; index++) {
    const from = Math.floor(index * block)
    const to = Math.min(length, Math.floor((index + 1) * block))
    let max = 0
    for (const data of channels) {
      for (let sample = from; sample < to; sample++) {
        const value = Math.abs(data[sample]!)
        if (value > max) max = value
      }
    }
    peaks[index] = Math.min(255, Math.round(max * 255))
  }
  return peaks
}

const peaksMagic = 'MPK1'
const peaksHeader = 16

export function encodePeaks(peaks: Uint8Array, perSecond: number, duration: number) {
  const bytes = new ArrayBuffer(peaksHeader + peaks.length)
  const view = new DataView(bytes)
  for (let index = 0; index < 4; index++) view.setUint8(index, peaksMagic.charCodeAt(index))
  view.setUint32(4, perSecond, true)
  view.setFloat64(8, duration, true)
  new Uint8Array(bytes, peaksHeader).set(peaks)
  return bytes
}

export function decodePeaks(bytes: ArrayBuffer) {
  const view = new DataView(bytes)
  const magic = bytes.byteLength >= peaksHeader ? String.fromCharCode(...new Uint8Array(bytes, 0, 4)) : ''
  const perSecond = magic === peaksMagic ? view.getUint32(4, true) : 0
  const duration = magic === peaksMagic ? view.getFloat64(8, true) : NaN
  if (!perSecond || perSecond > 1000 || !Number.isFinite(duration) || duration <= 0) {
    throw new Error('La forma de la onda guardada no es válida.')
  }
  return { perSecond, duration, peaks: new Uint8Array(bytes, peaksHeader) }
}

// ——— Encargo 6 ———

// Volumen de la canción: uno solo para todo el episodio, en decibeles enteros de −12 a +24. Se aplica a todo lo que
// suena desde la canción y a cada WAV de tramo; el audio grabado o importado aparte no lo lleva.
// Encargo 9: el máximo sube de +12 a +24 porque el sonido de una grabación de OBS llega mucho más bajo que una
// canción de estudio (la de prueba tiene su pico en −16,7 dB y necesita +16 para llegar a −1).
export const gainMin = -12
export const gainMax = 24
// «Nivelar» deja el pico más alto de la canción cerca de −1 dB.
export const levelTarget = -1

export function validGain(gain: unknown) {
  return gain === undefined || (typeof gain === 'number' && Number.isInteger(gain) && gain >= gainMin && gain <= gainMax)
}

export function clampGain(gain: number) {
  return Math.max(gainMin, Math.min(gainMax, Math.round(gain)))
}

// Factor de amplitud de una ganancia en decibeles.
export function gainFactor(gain = 0) {
  return Math.pow(10, gain / 20)
}

export function gainLabel(gain = 0) {
  return `${gain > 0 ? '+' : gain < 0 ? '−' : ''}${Math.abs(gain)} dB`
}

// Pico más alto de la forma de onda guardada, de 0 a 1.
export function peakLevel(peaks: Uint8Array) {
  let max = 0
  for (const value of peaks) if (value > max) max = value
  return max / 255
}

// Ganancia que deja el pico cerca de −1 dB, redondeada al dB y dentro de −12 a +24. Una canción en silencio queda en 0.
export function levelGain(peak: number) {
  if (!(peak > 0)) return 0
  return clampGain(levelTarget - 20 * Math.log10(peak))
}

// Con esta ganancia el pico pasa de 0 dB: al generar, esas muestras se recortan a ±1.
export function saturates(peak: number, gain = 0) {
  return peak * gainFactor(gain) > 1 + 1e-9
}

// ——— Encargo 9: elegir la canción ———

// La canción recién elegida parte nivelada, igual que con el botón «Nivelar», venga de un audio o de un video:
// así una grabación de OBS no queda casi muda. Sin ganancia (0 dB) no se guarda el dato, como hace el panel.
// Los episodios guardados no pasan por aquí: conservan el volumen que tienen.
export function leveledSong(asset: AudioAsset, peaks: string | undefined, duration: number, values: Uint8Array): EpisodeSong {
  const gain = levelGain(peakLevel(values))
  return { asset, ...(peaks ? { peaks } : {}), duration, ...(gain ? { gain } : {}) }
}

// Cambia la canción del episodio. load prepara la nueva entera (copiarla o sacarla del video, su forma de onda y
// su volumen); solo si todo eso sale bien se reemplaza la anterior y se quitan sus tramos. Si load falla, el
// episodio queda con su canción y sus tramos tal como estaban. Devuelve las tarjetas que perdieron su tramo.
export async function replaceSong(episode: Episode, load: () => Promise<EpisodeSong>): Promise<Card[]> {
  const next = await load()
  const cleared = episode.cards.filter((card) => card.songRange)
  for (const card of cleared) {
    delete card.songRange
    delete card.audio
  }
  episode.song = next
  return cleared
}

// Clave del WAV de un tramo: cambia con el tramo y con el volumen de la canción.
export function clipKey(range: SongRange, gain = 0) {
  return `${rangeKey(range)}@${gain}`
}

// ——— Arrastre de las ondas ———

// Un movimiento menor que esto, en píxeles, es un clic y no un arrastre.
export const dragThreshold = 4

export function isDrag(dx: number, dy = 0) {
  return Math.hypot(dx, dy) >= dragThreshold
}

export type SongView = { start: number; span: number }

// La vista nunca sale del largo de la canción ni baja de 2 s de ancho.
export function clampView(view: SongView, duration: number): SongView {
  const span = Math.max(Math.min(2, duration), Math.min(duration, view.span))
  return { start: Math.max(0, Math.min(duration - span, view.start)), span }
}

// Correr la vista: en la onda grande el contenido sigue al puntero (arrastrar a la derecha muestra lo anterior); en la
// onda chica el recuadro sigue al puntero.
export function panView(view: SongView, seconds: number, duration: number) {
  return clampView({ start: view.start + seconds, span: view.span }, duration)
}
