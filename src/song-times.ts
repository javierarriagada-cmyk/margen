// Encargo 9: «Pegar tiempos» en el panel de la canción. Javier pega una lista con una línea por tarjeta, por ejemplo
//   P  0:12,3 - 0:19,0
//   1  1:05,2 - 1:12
//   2  72,5 - 78,1
// y Margen pone todos esos tramos de una vez. Es solo texto: Margen no escucha ni transcribe nada. Este archivo es
// el análisis, puro y sin pantalla, para que se pueda probar entero y para que la pantalla solo muestre lo que dice.
import type { Card, SongRange } from './model.js'
import { limitRange, maxRangeSeconds, roundTenth, songEnd, songTargets } from './song.js'

// Un tiempo: segundos (72,5), m:ss (1:05,2) o h:mm:ss (1:02:05), con una décima opcional y coma o punto.
const time = String.raw`\d+(?::\d+){0,2}(?:[.,]\d+)?`
// P o el número de la cita, el inicio y el final. Entre los dos tiempos va un guion, una raya o solo espacios.
const linePattern = new RegExp(String.raw`^\s*(P|\d+)\s+(${time})\s*(?:[-–—]|\s)\s*(${time})\s*$`, 'i')

export type PastedRange = {
  line: number
  cardId: string
  // «la portada» o «la cita 3», para el resumen.
  name: string
  range: SongRange
  // El tramo que tenía la tarjeta y que este reemplaza (solo si era otro).
  replaces?: SongRange
  // El tramo pegado pasaba de 7 s y quedó en inicio + 7 s.
  shortened: boolean
}
export type PastedError = { line: number; message: string }
export type PastedTimes = { ranges: PastedRange[]; errors: PastedError[] }

// Segundos de un tiempo escrito, o un motivo si no se entiende. Los minutos y segundos de m:ss y h:mm:ss van de
// 00 a 59 y se escriben con dos cifras, como los muestra el panel; un tiempo con más de una décima tampoco vale,
// porque los tramos se guardan con una décima y redondear en silencio movería el corte que Javier escuchó.
export function parseClock(text: string): number | string {
  const [whole, decimals] = text.replace(',', '.').split('.')
  if (decimals !== undefined && decimals.length !== 1) return `«${text}» tiene más de una décima`
  const parts = whole!.split(':')
  if (parts.slice(1).some((part) => part.length !== 2)) return `«${text}»: los minutos y segundos van con dos cifras, como en 1:05`
  const numbers = parts.map(Number)
  if (numbers.slice(1).some((value) => value > 59)) return `«${text}»: los minutos y segundos van de 00 a 59`
  const seconds = numbers.reduce((total, value) => total * 60 + value, 0) + (decimals === undefined ? 0 : Number(decimals) / 10)
  return roundTenth(seconds)
}

// Analiza el texto pegado contra las tarjetas del episodio y el largo de la canción. Las líneas se cuentan desde 1,
// también las vacías (que se ignoran), para que el número coincida con el que Javier ve en el cuadro. Con un solo
// error la pantalla no aplica nada; por eso aquí se juntan todos, cada uno con su línea.
export function parsePastedTimes(text: string, cards: Card[], duration: number): PastedTimes {
  const targets = songTargets(cards)
  const quotes = targets.filter((card) => card.kind === 'quote')
  const cover = targets.find((card) => card.kind === 'cover')
  const end = songEnd(duration)
  const seen = new Map<string, number>()
  const ranges: PastedRange[] = []
  const errors: PastedError[] = []
  text.split(/\r\n|\r|\n/).forEach((raw, index) => {
    const line = index + 1
    if (!raw.trim()) return
    const fail = (message: string) => { errors.push({ line, message }) }
    const match = linePattern.exec(raw)
    if (!match) return fail('no se entiende. Escribe P o el número de la cita, el inicio y el final, por ejemplo «1  1:05,2 - 1:12».')
    const [, which, startText, endText] = match
    const start = parseClock(startText!)
    const finish = parseClock(endText!)
    if (typeof start === 'string') return fail(`${start}.`)
    if (typeof finish === 'string') return fail(`${finish}.`)
    const isCover = which!.toUpperCase() === 'P'
    const card = isCover ? cover : quotes[Number(which) - 1]
    const name = isCover ? 'la portada' : `la cita ${Number(which)}`
    if (!card) return fail(isCover ? 'el episodio no tiene portada.' : `no hay cita ${Number(which)} (el episodio tiene ${quotes.length}).`)
    const repeated = seen.get(card.id)
    if (repeated !== undefined) return fail(`${name} ya está en la línea ${repeated}.`)
    seen.set(card.id, line)
    if (finish <= start) return fail('el final tiene que quedar después del inicio.')
    if (finish > end + 1e-9) return fail(`el final pasa del largo de la canción (${formatClock(end)}).`)
    const limited = limitRange({ start, end: finish })
    const previous = card.songRange
    const replaces = previous && (previous.start !== limited.range.start || previous.end !== limited.range.end) ? { ...previous } : undefined
    ranges.push({ line, cardId: card.id, name, range: limited.range, ...(replaces ? { replaces } : {}), shortened: limited.shortened })
  })
  return { ranges, errors }
}

// Pone de una vez los tramos analizados. Con un solo error no pone ninguno: lo pegado se corrige y se vuelve a
// aplicar entero. Las tarjetas que no están en la lista conservan el suyo. El WAV de cada tarjeta cambiada queda
// viejo a propósito: el editor lo vuelve a generar (syncSongClips) antes de guardar o grabar, y el almacén rechaza
// un tramo guardado con un WAV que no le corresponde. Devuelve las tarjetas cambiadas.
export function applyPastedTimes(cards: Card[], { ranges, errors }: PastedTimes): Card[] {
  const changed: Card[] = []
  if (errors.length) return changed
  for (const pasted of ranges) {
    const card = cards.find((item) => item.id === pasted.cardId)
    if (!card) continue
    if (card.songRange?.start === pasted.range.start && card.songRange?.end === pasted.range.end) continue
    card.songRange = { ...pasted.range }
    changed.push(card)
  }
  return changed
}

// Resumen antes de aplicar: cuántos tramos se reconocieron, cuáles reemplazan uno existente y cuáles se acortan.
export function pastedSummary({ ranges }: PastedTimes): string[] {
  const names = (list: PastedRange[]) => list.map((item) => item.name).join(', ')
  const replaced = ranges.filter((item) => item.replaces)
  const shortened = ranges.filter((item) => item.shortened)
  const lines = [ranges.length === 1 ? 'Se reconoció 1 tramo.' : `Se reconocieron ${ranges.length} tramos.`]
  if (replaced.length) lines.push(`Reemplazan el tramo que tenían: ${names(replaced)}.`)
  if (shortened.length) lines.push(`Se acortan a ${maxRangeSeconds} s: ${names(shortened)}.`)
  return lines
}

// 452,3 → «7:32,3», como el reloj del panel.
function formatClock(seconds: number) {
  const minutes = Math.floor(seconds / 60)
  const rest = roundTenth(seconds - minutes * 60)
  return `${minutes}:${rest < 10 ? '0' : ''}${rest.toFixed(1).replace('.', ',')}`
}
