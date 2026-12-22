import { maxClipBytes, maxSongBytes } from './model.js'
import { fadeLengths, gainFactor } from './song.js'

// fade aplica los fundidos lineales de amplitud de los tramos de canción (entrada 60 ms, salida 800 ms o la cuarta
// parte del tramo si dura menos de 3 s): la primera y la última muestra quedan en cero. El audio propio va sin fundido.
// gain es el volumen de la canción en decibeles (encargo 6), aplicado junto con el fundido; lo que pase de ±1 se
// recorta. El audio propio va sin ganancia.
export function encodeClip(source: AudioBuffer, start: number, end: number, fade = false, gain = 0): ArrayBuffer {
  const first = Math.max(0, Math.min(source.length, Math.round(start * source.sampleRate)))
  const last = Math.min(source.length, Math.round(end * source.sampleRate))
  const frames = last - first
  const channels = source.numberOfChannels
  const size = frames * channels * 2
  if (!Number.isSafeInteger(size) || frames < 1 || size + 44 > maxClipBytes) {
    throw new Error('El extracto es demasiado largo o está vacío. Ajusta el inicio y el final.')
  }

  const bytes = new ArrayBuffer(size + 44)
  const view = new DataView(bytes)
  writeHeader(view, size, channels, source.sampleRate)
  const lengths = fadeLengths(frames / source.sampleRate)
  const fadeInFrames = Math.max(1, Math.round(lengths.in * source.sampleRate))
  const fadeOutFrames = Math.max(1, Math.round(lengths.out * source.sampleRate))
  const level = gainFactor(gain)
  const envelope = (offset: number) => level * (fade ? Math.min(1, offset / fadeInFrames, (frames - 1 - offset) / fadeOutFrames) : 1)
  for (let channel = 0; channel < channels; channel++) {
    const data = source.getChannelData(channel)
    for (let offset = 0; offset < frames; offset++) {
      const sample = Math.max(-1, Math.min(1, data[first + offset]! * envelope(offset)))
      view.setInt16(44 + (offset * channels + channel) * 2, sample < 0 ? sample * 32768 : sample * 32767, true)
    }
  }
  return bytes
}

// Lo mínimo de un AudioBuffer que hace falta para escribir un WAV (las pruebas pasan objetos con esta forma).
type Samples = Pick<AudioBuffer, 'length' | 'numberOfChannels' | 'sampleRate' | 'getChannelData'>

// Cuadros que se escriben entre una pausa y la siguiente: con 48 kHz es algo menos de medio minuto de canción.
const songBlock = 1 << 20

export const songTooLong = 'El sonido de esta grabación es demasiado largo para guardarlo como canción (más de 1 GiB). Exporta solo el audio y elige ese archivo.'

// Encargo 9: el sonido entero de una grabación de OBS, como WAV de 16 bits con los mismos canales y la misma
// frecuencia de lo decodificado, sin fundidos ni volumen (el volumen de la canción se aplica a cada tramo). No
// pasa por encodeClip a propósito: el tope de un tramo es maxClipBytes (128 MB) y una canción de 25 minutos en
// estéreo ya pesa unos 290 MB, así que tiene su propio tope, maxSongBytes. El tamaño se revisa antes de reservar
// la memoria. pause se espera cada songBlock cuadros para que la ventana pinte y no quede congelada mientras escribe.
export async function encodeSong(source: Samples, pause?: () => Promise<void>): Promise<ArrayBuffer> {
  const frames = source.length
  const channels = source.numberOfChannels
  const size = frames * channels * 2
  if (frames < 1 || channels < 1) throw new Error('No se pudo leer el sonido de este video. Prueba con otra grabación o con un archivo de audio.')
  if (!Number.isSafeInteger(size) || size + 44 > maxSongBytes) throw new Error(songTooLong)
  const bytes = new ArrayBuffer(size + 44)
  const view = new DataView(bytes)
  writeHeader(view, size, channels, source.sampleRate)
  const data = Array.from({ length: channels }, (_, channel) => source.getChannelData(channel))
  for (let from = 0; from < frames; from += songBlock) {
    const to = Math.min(frames, from + songBlock)
    for (let channel = 0; channel < channels; channel++) {
      const samples = data[channel]!
      for (let offset = from; offset < to; offset++) {
        const sample = Math.max(-1, Math.min(1, samples[offset]!))
        view.setInt16(44 + (offset * channels + channel) * 2, sample < 0 ? sample * 32768 : sample * 32767, true)
      }
    }
    if (pause && to < frames) await pause()
  }
  return bytes
}

function writeHeader(view: DataView, size: number, channels: number, rate: number) {
  const ascii = (offset: number, value: string) => {
    for (let index = 0; index < value.length; index++) view.setUint8(offset + index, value.charCodeAt(index))
  }
  ascii(0, 'RIFF')
  view.setUint32(4, size + 36, true)
  ascii(8, 'WAVE')
  ascii(12, 'fmt ')
  view.setUint32(16, 16, true)
  view.setUint16(20, 1, true)
  view.setUint16(22, channels, true)
  view.setUint32(24, rate, true)
  view.setUint32(28, rate * channels * 2, true)
  view.setUint16(32, channels * 2, true)
  view.setUint16(34, 16, true)
  ascii(36, 'data')
  view.setUint32(40, size, true)
}
