// Encargo 9: la canción del episodio puede venir de una grabación de OBS. Aquí está lo que decide si el archivo
// elegido se copia tal cual (un audio, como siempre) o si hay que sacarle el sonido (un video). No toca el disco
// ni el DOM: el proceso principal le pasa la extensión y los primeros bytes del archivo, y las pruebas lo usan igual.
import { audioTypes } from './model.js'

// Contenedores de video que «Elegir canción» acepta. webm también es un audio (MediaRecorder graba webm de solo
// sonido), así que para él se miran sus pistas antes de decidir.
export const songVideoExtensions = ['mp4', 'mkv', 'mov', 'webm'] as const
// Tope de la grabación de origen. El video entero pasa por la memoria del editor para decodificarlo, y una
// grabación de más de 1 GiB ya es de más de una hora: conviene exportar solo el audio.
export const maxSongVideoBytes = 1024 * 1024 * 1024
// Bytes del comienzo del archivo que se leen para buscar las pistas de un webm. Las pistas (Tracks) van antes del
// primer bloque de imagen o sonido, así que en los webm de OBS y del navegador quedan dentro de los primeros KB.
export const probeBytes = 4 * 1024 * 1024

export type SongSourceKind = 'audio' | 'video' | 'unsupported'

// Identificadores de Matroska/WebM que hacen falta para llegar al tipo de cada pista.
const ebmlHeader = 0x1a45dfa3
const segment = 0x18538067
const tracks = 0x1654ae6b
const trackEntry = 0xae
const trackType = 0x83
const cluster = 0x1f43b675
const videoTrack = 1

type Element = { id: number; start: number; end: number; unknown: boolean }

// Lee la cabecera de un elemento EBML en pos: el identificador conserva sus bits de largo (así lo escribe la
// especificación) y el tamaño no. Un tamaño con todos sus bits en uno es «desconocido» (grabaciones en vivo).
function element(bytes: Uint8Array, pos: number): Element | null {
  const first = bytes[pos]
  if (first === undefined || first === 0) return null
  const idLength = Math.clz32(first) - 23
  if (idLength > 4 || pos + idLength > bytes.length) return null
  let id = 0
  for (let index = 0; index < idLength; index++) id = id * 256 + bytes[pos + index]!
  const sizeAt = pos + idLength
  const sizeFirst = bytes[sizeAt]
  if (sizeFirst === undefined || sizeFirst === 0) return null
  const sizeLength = Math.clz32(sizeFirst) - 23
  if (sizeAt + sizeLength > bytes.length) return null
  let size = sizeFirst & (0xff >> sizeLength)
  let allOnes = size === 0xff >> sizeLength
  for (let index = 1; index < sizeLength; index++) {
    const byte = bytes[sizeAt + index]!
    size = size * 256 + byte
    allOnes &&= byte === 0xff
  }
  const start = sizeAt + sizeLength
  return { id, start, end: allOnes ? Infinity : start + size, unknown: allOnes }
}

// ¿El comienzo de este Matroska/WebM declara una pista de video? true o false si encontró las pistas completas;
// undefined si no pudo saberlo (no es Matroska, está dañado o las pistas no caben en lo leído).
export function matroskaHasVideo(head: Uint8Array): boolean | undefined {
  const header = element(head, 0)
  if (!header || header.id !== ebmlHeader || header.unknown) return undefined
  const body = element(head, header.end)
  if (!body || body.id !== segment) return undefined
  let pos = body.start
  while (pos < head.length) {
    const child = element(head, pos)
    if (!child || child.id === cluster) return undefined
    if (child.id === tracks) {
      if (child.unknown) return undefined
      let entryAt = child.start
      while (entryAt < Math.min(child.end, head.length)) {
        const entry = element(head, entryAt)
        if (!entry || entry.unknown) return undefined
        if (entry.id === trackEntry) {
          let fieldAt = entry.start
          while (fieldAt < Math.min(entry.end, head.length)) {
            const field = element(head, fieldAt)
            if (!field || field.unknown) return undefined
            if (field.id === trackType && field.end <= head.length) {
              let value = 0
              for (let index = field.start; index < field.end; index++) value = value * 256 + head[index]!
              if (value === videoTrack) return true
            }
            fieldAt = field.end
          }
        }
        entryAt = entry.end
      }
      // Sin video entre las pistas: solo es seguro si se leyeron todas.
      return child.end <= head.length ? false : undefined
    }
    if (child.unknown) return undefined
    pos = child.end
  }
  return undefined
}

// Qué hacer con el archivo elegido. Un webm cuyo comienzo no deja ver las pistas va por el camino del video:
// sacar el sonido sirve igual para uno de solo audio, y así nunca se guarda un video como canción.
export function songSourceKind(extension: string, head?: Uint8Array): SongSourceKind {
  const type = extension.toLowerCase()
  if (type === 'webm') return head && matroskaHasVideo(head) === false ? 'audio' : 'video'
  if ((songVideoExtensions as readonly string[]).includes(type)) return 'video'
  return Object.hasOwn(audioTypes, type) ? 'audio' : 'unsupported'
}

// Nombre visible de la canción sacada de un video: el del archivo original con extensión .wav.
export function wavName(name: string) {
  const base = name.replace(/\.[^./\\]*$/, '').trim()
  return `${base || 'Canción'}.wav`
}
