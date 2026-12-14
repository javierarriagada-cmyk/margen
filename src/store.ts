import { constants } from 'node:fs'
import { copyFile, lstat, mkdir, open, readFile, readdir, rename, rm, stat, writeFile } from 'node:fs/promises'
import { join, basename, dirname, extname } from 'node:path'
import { randomUUID } from 'node:crypto'
import { audioTypes, effectKinds, entranceEffects, frames, highlightModes, imageTypes, kinds, layoutWidth, maxClipBytes, quoteVariants, textOpacityRange, textSizeRange, validHighlight, videoTypes } from './model.js'
import type { AudioAsset, Episode, EpisodeSummary, ImageAsset, MediaAsset, VideoAsset } from './model.js'

const validId = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/

function requireId(id: string) {
  if (typeof id !== 'string' || !validId.test(id)) throw new Error('Identificador inválido.')
  return id
}

function validLayout(layout: Episode['cards'][number]['layout']) {
  if (!layout) return false
  const { x, y, width, baseWidth } = layout
  return [x, y, width, baseWidth].every(Number.isFinite) && x >= 0 && x <= 100 && y >= 0 && y <= 100 &&
    width >= layoutWidth.min && width <= layoutWidth.max && baseWidth >= layoutWidth.min && baseWidth <= layoutWidth.max
}

export function newEpisode(): Episode {
  return {
    version: 1, id: randomUUID(), appearance: { size: 36, opacity: 78 }, cards: [
      { id: randomUUID(), kind: 'cover', title: '', text: '', entranceEffect: 'apertura' },
      { id: randomUUID(), kind: 'farewell', title: 'Gracias por acompañarme', text: '' },
    ],
  }
}

function validate(episode: Episode) {
  if (episode?.version !== 1 || !Array.isArray(episode.cards) || episode.cards.length < 2) {
    throw new Error('El formato del episodio no es válido.')
  }
  requireId(episode.id)
  const { size, opacity } = episode.appearance ?? {}
  if (!Number.isInteger(size) || size < 24 || size > 46 || !Number.isInteger(opacity) || opacity < 30 || opacity > 100) {
    throw new Error('El tamaño o la opacidad están fuera de rango.')
  }
  const seen = new Set<string>()
  const { palette, cameraOpening, frame } = episode.appearance
  if ((palette !== undefined && !['graphite', 'paper', 'night'].includes(palette)) ||
      (cameraOpening !== undefined && typeof cameraOpening !== 'boolean') ||
      (frame !== undefined && (typeof frame !== 'string' || !Object.hasOwn(frames, frame)))) throw new Error('El estilo del episodio no es válido.')
  for (const [index, card] of episode.cards.entries()) {
    requireId(card?.id)
    if (seen.has(card.id) || !Object.hasOwn(kinds, card.kind) ||
      (card.kind === 'cover') !== (index === 0) ||
      (card.kind === 'farewell') !== (index === episode.cards.length - 1) ||
      typeof card.title !== 'string' || typeof card.text !== 'string') {
      throw new Error('Hay una tarjeta inválida en el episodio.')
    }
    seen.add(card.id)
    if (card.opacity !== undefined && (!Number.isInteger(card.opacity) || card.opacity < 30 || card.opacity > 100)) {
      throw new Error('La opacidad de la tarjeta está fuera de rango.')
    }
    // La variante solo dibuja citas; en otras tarjetas se ignora, pero tiene que ser una de las cinco.
    if (card.variant !== undefined && (typeof card.variant !== 'string' || !Object.hasOwn(quoteVariants, card.variant))) {
      throw new Error('La variante de la cita no es válida.')
    }
    if (card.textOpacity !== undefined && (!Number.isInteger(card.textOpacity) ||
      card.textOpacity < textOpacityRange.min || card.textOpacity > textOpacityRange.max)) {
      throw new Error('La opacidad de la letra está fuera de rango.')
    }
    if (card.highlightMode !== undefined && (card.kind !== 'quote' || typeof card.highlightMode !== 'string' || !Object.hasOwn(highlightModes, card.highlightMode))) {
      throw new Error('El efecto de la frase no es válido.')
    }
    if (card.photoFocus !== undefined && (card.kind !== 'image' || !['left', 'center', 'right', 'top', 'bottom'].includes(card.photoFocus))) {
      throw new Error('El punto de acercamiento de la imagen no es válido.')
    }
    if (card.entranceEffect === 'editorial' && card.kind !== 'cover') throw new Error('El título por capas requiere una portada.')
    if ((card.coverEffect === 'gallery' || card.entranceEffect === 'gallery') && card.kind !== 'image' && card.kind !== 'video') {
      throw new Error('La apertura de galería requiere una imagen o un video.')
    }
    if ((card.coverEffect === 'apertura' || card.entranceEffect === 'apertura') && card.kind !== 'cover') throw new Error('La apertura requiere una portada.')
    if ((card.coverEffect === 'revelado' || card.entranceEffect === 'revelado') && !effectKinds.revelado!.includes(card.kind)) {
      throw new Error('El revelado de copia requiere una imagen o un video.')
    }
    if (card.highlight !== undefined && (card.kind !== 'quote' || !validHighlight(card.text, card.highlight))) {
      throw new Error('La frase destacada de una cita no es válida.')
    }
    if (card.coverEffect !== undefined && (card.kind !== 'cover' || !Object.hasOwn(entranceEffects, card.coverEffect))) {
      throw new Error('El efecto de portada no es válido.')
    }
    if (card.entranceEffect !== undefined && (!['cover', 'image', 'video'].includes(card.kind) || !Object.hasOwn(entranceEffects, card.entranceEffect))) {
      throw new Error('El efecto de entrada no es válido.')
    }
    if (card.image !== undefined) {
      if (card.kind !== 'image' || !card.image || typeof card.image.name !== 'string' ||
        !Object.hasOwn(imageTypes, card.image.extension)) throw new Error('La imagen de una tarjeta no es válida.')
      requireId(card.image.id)
    }
    if (card.video !== undefined) {
      if ((card.kind !== 'video' && card.kind !== 'quote') || !card.video || typeof card.video.name !== 'string' ||
        !Object.hasOwn(videoTypes, card.video.extension)) throw new Error('El video de una tarjeta no es válido.')
      requireId(card.video.id)
    }
    if (card.textSize !== undefined && (!Number.isInteger(card.textSize) ||
      card.textSize < textSizeRange.min || card.textSize > textSizeRange.max)) throw new Error('El tamaño de letra de una tarjeta no es válido.')
    if (card.layout !== undefined && !validLayout(card.layout)) throw new Error('La posición de una tarjeta no es válida.')
    if (card.videoLayout !== undefined && (card.kind !== 'quote' || !card.video || !validLayout(card.videoLayout))) {
      throw new Error('La posición del video asociado no es válida.')
    }
    if (card.audio !== undefined) {
      if (card.kind !== 'quote' || !card.audio || typeof card.audio.name !== 'string' ||
        !Object.hasOwn(audioTypes, card.audio.extension)) throw new Error('El audio de una cita no es válido.')
      requireId(card.audio.id)
    }
  }
}

export class EpisodeStore {
  constructor(private root: string) {}

  private folder(id: string) { return join(this.root, requireId(id)) }

  audioPath(id: string, asset: AudioAsset) {
    if (!Object.hasOwn(audioTypes, asset.extension)) throw new Error('Formato de audio no compatible.')
    return join(this.folder(id), 'audio', `${requireId(asset.id)}.${asset.extension}`)
  }

  imagePath(id: string, asset: Pick<ImageAsset, 'id' | 'extension'>) {
    if (!Object.hasOwn(imageTypes, asset.extension)) throw new Error('Formato de imagen no compatible.')
    return join(this.folder(id), 'images', `${requireId(asset.id)}.${asset.extension}`)
  }

  videoPath(id: string, asset: Pick<VideoAsset, 'id' | 'extension'>) {
    if (!Object.hasOwn(videoTypes, asset.extension)) throw new Error('Formato de video no compatible.')
    return join(this.folder(id), 'videos', `${requireId(asset.id)}.${asset.extension}`)
  }

  async trashEpisode(id: string, move: (path: string) => Promise<void>) {
    const directory = this.folder(id)
    if (!(await lstat(directory)).isDirectory()) throw new Error('La carpeta del episodio no es válida.')
    await move(directory)
  }

  async importAudio(id: string, path: string): Promise<AudioAsset> {
    return this.importFile(path, (asset) => this.audioPath(id, asset))
  }

  async importImage(id: string, path: string): Promise<ImageAsset> {
    return this.importFile(path, (asset) => this.imagePath(id, asset))
  }

  async importVideo(id: string, path: string): Promise<VideoAsset> {
    return this.importFile(path, (asset) => this.videoPath(id, asset))
  }

  private async importFile(path: string, resolveDestination: (asset: MediaAsset) => string): Promise<MediaAsset> {
    const asset = { id: randomUUID(), name: basename(path), extension: extname(path).slice(1).toLowerCase() }
    const destination = resolveDestination(asset)
    await mkdir(dirname(destination), { recursive: true })
    try {
      await copyFile(path, destination, constants.COPYFILE_EXCL)
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') await rm(destination, { force: true }).catch(() => {})
      throw error
    }
    return asset
  }

  async readAudio(id: string, asset: AudioAsset): Promise<Uint8Array> {
    const file = this.audioPath(id, asset)
    if ((await stat(file)).size > maxClipBytes) throw new Error('El archivo es demasiado grande para recortarlo en Margen.')
    return Uint8Array.from(await readFile(file))
  }

  async saveClip(id: string, bytes: ArrayBuffer): Promise<AudioAsset> {
    if (!(bytes instanceof ArrayBuffer) || bytes.byteLength <= 44 || bytes.byteLength > maxClipBytes) {
      throw new Error('El tamaño del extracto está fuera de rango.')
    }
    const clip = Buffer.from(bytes)
    if (clip.toString('ascii', 0, 4) !== 'RIFF' || clip.toString('ascii', 8, 12) !== 'WAVE' ||
      clip.readUInt32LE(4) !== clip.length - 8 || clip.readUInt32LE(40) !== clip.length - 44) {
      throw new Error('El formato del extracto no es válido.')
    }
    const asset = { id: randomUUID(), name: 'Extracto de la cita.wav', extension: 'wav' }
    const destination = this.audioPath(id, asset)
    await mkdir(join(this.folder(id), 'audio'), { recursive: true })
    try {
      await writeFile(destination, clip, { flag: 'wx', flush: true })
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') await rm(destination, { force: true }).catch(() => {})
      throw error
    }
    return asset
  }

  async list(): Promise<EpisodeSummary[]> {
    const dirs = await readdir(this.root, { withFileTypes: true }).catch((error) => {
      if (error.code === 'ENOENT') return []
      throw error
    })
    const episodes: EpisodeSummary[] = []
    for (const dir of dirs) {
      if (!dir.isDirectory() || !validId.test(dir.name)) continue
      try {
        const { id, cards } = await this.load(dir.name)
        episodes.push({ id, title: cards[0].title.trim() || 'Episodio sin título' })
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
          episodes.push({ id: dir.name, title: `Episodio ilegible (${dir.name.slice(0, 8)})` })
        }
      }
    }
    return episodes.sort((a, b) => a.title.localeCompare(b.title, 'es'))
  }

  async load(id: string): Promise<Episode> {
    const episode = JSON.parse(await readFile(join(this.folder(id), 'episode.json'), 'utf8')) as Episode
    validate(episode)
    if (episode.id !== id) throw new Error('El identificador del episodio no coincide con su carpeta.')
    return episode
  }

  async save(episode: Episode) {
    validate(episode)
    const directory = this.folder(episode.id)
    for (const card of episode.cards) {
      if (card.audio && !(await stat(this.audioPath(episode.id, card.audio))).isFile()) {
        throw new Error('Falta el archivo de audio de una cita.')
      }
      if (card.image && !(await stat(this.imagePath(episode.id, card.image))).isFile()) {
        throw new Error('Falta el archivo de imagen de una tarjeta.')
      }
      if (card.video && !(await stat(this.videoPath(episode.id, card.video))).isFile()) {
        throw new Error('Falta el archivo de video de una tarjeta.')
      }
    }
    await mkdir(directory, { recursive: true })
    const temporary = join(directory, `${randomUUID()}.tmp`)
    try {
      const file = await open(temporary, 'wx')
      try {
        await file.writeFile(`${JSON.stringify(episode, null, 2)}\n`)
        await file.sync()
      } finally {
        await file.close()
      }
      await rename(temporary, join(directory, 'episode.json'))
    } finally {
      await rm(temporary, { force: true }).catch(() => {})
    }
  }
}
