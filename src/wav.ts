import { maxClipBytes } from './model.js'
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
  view.setUint32(24, source.sampleRate, true)
  view.setUint32(28, source.sampleRate * channels * 2, true)
  view.setUint16(32, channels * 2, true)
  view.setUint16(34, 16, true)
  ascii(36, 'data')
  view.setUint32(40, size, true)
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
