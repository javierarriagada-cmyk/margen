import { constants } from 'node:fs'
import { copyFile, lstat, mkdir, open, readFile, readdir, rename, rm, stat, writeFile } from 'node:fs/promises'
import { join, basename, dirname, extname } from 'node:path'
import { randomUUID } from 'node:crypto'
import { audioTypes, effectKinds, entranceEffects, farewellIcons, farewellLayouts, frames, highlightModes, imageTypes, kinds, layoutWidth, maxClipBytes, maxSongBytes, quoteVariants, textOpacityRange, textSizeRange, validHighlight, videoTypes } from './model.js'
import type { AudioAsset, Episode, EpisodeSong, EpisodeSummary, ImageAsset, MediaAsset, SongRange, VideoAsset } from './model.js'
import { clipKey, decodePeaks, maxRangeSeconds, shortenLongRanges, validGain, validSongRange } from './song.js'

const validId = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/
const validPeaks = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}\.peaks$/
// Archivo temporal que deja un guardado interrumpido junto a episode.json.
const temporaryFile = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}\.tmp$/
const assetFile = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}\.([a-z0-9]+)$/
// Subcarpetas que Margen crea dentro de un episodio y las extensiones que escribe en cada una.
const assetFolders: Readonly<Record<string, (extension: string) => boolean>> = {
  audio: (extension) => Object.hasOwn(audioTypes, extension),
  song: (extension) => Object.hasOwn(audioTypes, extension) || extension === 'peaks',
  images: (extension) => Object.hasOwn(imageTypes, extension),
  videos: (extension) => Object.hasOwn(videoTypes, extension),
}
// maxSongBytes vive en model.ts desde el encargo 9; se sigue exportando desde aquí para quien lo importaba.
export { maxSongBytes }
const maxSongSeconds = 4 * 60 * 60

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
      { id: randomUUID(), kind: 'farewell', title: 'Gracias por acompañarme, y por compartir este video', text: '', farewellIcon: 'share', farewellLayout: 'pantalla-final' },
    ],
  }
}

function validAudio(asset: AudioAsset | undefined) {
  return Boolean(asset) && typeof asset === 'object' && typeof asset!.name === 'string' &&
    Object.hasOwn(audioTypes, asset!.extension) && typeof asset!.id === 'string' && validId.test(asset!.id)
}

function validSong(song: EpisodeSong) {
  return Boolean(song) && typeof song === 'object' && validAudio(song.asset) &&
    typeof song.duration === 'number' && Number.isFinite(song.duration) && song.duration > 0 && song.duration <= maxSongSeconds &&
    (song.peaks === undefined || (typeof song.peaks === 'string' && validPeaks.test(song.peaks))) && validGain(song.gain)
}

export function validate(episode: Episode) {
  if (episode?.version !== 1 || !Array.isArray(episode.cards) || episode.cards.length < 2) {
    throw new Error('El formato del episodio no es válido.')
  }
  requireId(episode.id)
  if (episode.song !== undefined && !validSong(episode.song)) throw new Error('La canción del episodio no es válida.')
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
    if (card.farewellIcon !== undefined && (card.kind !== 'farewell' || !Object.hasOwn(farewellIcons, card.farewellIcon))) {
      throw new Error('El ícono de la despedida no es válido.')
    }
    if (card.farewellLayout !== undefined && (card.kind !== 'farewell' || typeof card.farewellLayout !== 'string' ||
      !Object.hasOwn(farewellLayouts, card.farewellLayout))) {
      throw new Error('La composición de la despedida no es válida.')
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
    if (card.songRange !== undefined) {
      if ((card.kind !== 'quote' && card.kind !== 'cover') || !episode.song) throw new Error('Un tramo de canción requiere una cita o la portada de un episodio con canción.')
      if (!validSongRange(card.songRange, episode.song.duration)) throw new Error(`Un tramo de la canción no es válido: revisa que el final quede después del inicio, dentro de la canción y a no más de ${maxRangeSeconds} s del inicio.`)
      if (!card.audio) throw new Error('Falta el audio de un tramo de la canción.')
    }
    if (card.audio !== undefined) {
      // La portada solo lleva audio cuando es un tramo de la canción; las citas pueden llevar audio propio.
      if (!(card.kind === 'quote' || (card.kind === 'cover' && card.songRange)) || !validAudio(card.audio)) {
        throw new Error('El audio de una cita no es válido.')
      }
    }
  }
}

// Lo que se envió a la Papelera al abrir Margen: archivos y su peso, carpetas vacías y envíos que fallaron.
export interface CleanupReport { files: number; bytes: number; emptyFolders: number; failed: number }
// Algo que se puede enviar a la Papelera: una carpeta entera o un archivo suelto, con lo que contiene.
export interface CleanupTarget { path: string; files: number; bytes: number }

function megabytes(bytes: number) {
  const value = bytes / (1024 * 1024)
  if (value < 0.05) return 'menos de 0,1 MB'
  return `${value < 10 ? value.toFixed(1).replace('.', ',') : Math.round(value)} MB`
}

const files = (count: number) => `${count} ${count === 1 ? 'archivo' : 'archivos'}`

// La línea de estado que cuenta la limpieza; vacía si no se envió ni falló nada.
export function cleanupMessage({ files: sent, bytes, emptyFolders, failed }: CleanupReport) {
  const parts: string[] = []
  if (sent) parts.push(`Se ${sent === 1 ? 'envió' : 'enviaron'} a la Papelera ${files(sent)} de episodios sin guardar (${megabytes(bytes)}).`)
  else if (emptyFolders) parts.push(`Se ${emptyFolders === 1 ? 'envió a la Papelera una carpeta vacía' : `enviaron a la Papelera ${emptyFolders} carpetas vacías`} de episodios sin guardar.`)
  if (failed) {
    parts.push(sent || emptyFolders
      ? `No se ${failed === 1 ? 'pudo enviar 1 archivo' : `pudieron enviar ${files(failed)}`}; quedan en la carpeta de episodios.`
      : `No se ${failed === 1 ? 'pudo' : 'pudieron'} enviar a la Papelera ${files(failed)} de episodios sin guardar; quedan en la carpeta de episodios.`)
  }
  return parts.join(' ')
}

interface ScannedFile { path: string; size: number }

// Recorre la carpeta de un episodio. Devuelve null si hay algo que Margen no escribe (una subcarpeta o un archivo
// desconocido, un enlace o un nombre que no es de identificador): esa carpeta no se toca.
async function scanEpisodeFolder(directory: string) {
  let saved = false
  const found: ScannedFile[] = []
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name)
    if (entry.isFile() && entry.name === 'episode.json') saved = true
    else if (entry.isFile() && temporaryFile.test(entry.name)) found.push({ path, size: (await lstat(path)).size })
    else if (entry.isDirectory() && Object.hasOwn(assetFolders, entry.name)) {
      for (const item of await readdir(path, { withFileTypes: true })) {
        const extension = assetFile.exec(item.name)?.[1]
        if (!item.isFile() || !extension || !assetFolders[entry.name]!(extension)) return null
        const file = join(path, item.name)
        found.push({ path: file, size: (await lstat(file)).size })
      }
    } else return null
  }
  return { saved, found }
}

// Un WAV como los que escribe el editor: cabecera RIFF/WAVE de 44 bytes y tamaños que cuadran con el archivo.
function checkedWav(bytes: ArrayBuffer, message: string) {
  const wav = Buffer.from(bytes)
  if (wav.toString('ascii', 0, 4) !== 'RIFF' || wav.toString('ascii', 8, 12) !== 'WAVE' ||
    wav.readUInt32LE(4) !== wav.length - 8 || wav.readUInt32LE(40) !== wav.length - 44) {
    throw new Error(message)
  }
  return wav
}

export class EpisodeStore {
  // Archivos de canción, forma de onda y tramos creados en esta sesión y todavía sin guardar en el episodio: al
  // guardar se borran los que ya no use ninguna tarjeta, para que no se acumulen WAV huérfanos.
  private pending = new Map<string, Set<string>>()
  // Tramo con que se generó cada WAV de canción en esta sesión, para no guardar un tramo con un WAV que no le corresponde.
  private clipRanges = new Map<string, string>()

  constructor(private root: string) {}

  private remember(id: string, path: string) {
    const files = this.pending.get(id) ?? new Set<string>()
    files.add(path)
    this.pending.set(id, files)
  }

  private folder(id: string) { return join(this.root, requireId(id)) }

  audioPath(id: string, asset: AudioAsset) {
    if (!Object.hasOwn(audioTypes, asset.extension)) throw new Error('Formato de audio no compatible.')
    return join(this.folder(id), 'audio', `${requireId(asset.id)}.${asset.extension}`)
  }

  songPath(id: string, asset: Pick<AudioAsset, 'id' | 'extension'>) {
    if (!Object.hasOwn(audioTypes, asset.extension)) throw new Error('Formato de audio no compatible.')
    return join(this.folder(id), 'song', `${requireId(asset.id)}.${asset.extension}`)
  }

  peaksPath(id: string, name: string) {
    if (typeof name !== 'string' || !validPeaks.test(name)) throw new Error('Forma de onda inválida.')
    return join(this.folder(id), 'song', name)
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

  // Lo que dejó una sesión cerrada sin guardar: carpetas de episodio sin episode.json (enteras) y, en los episodios
  // guardados, los archivos que no usa su episode.json y los .tmp de un guardado interrumpido. Un episode.json
  // ilegible o inválido, o cualquier cosa que Margen no escribe, deja la carpeta como está. Solo debe llamarse al
  // abrir Margen, antes de que haya un episodio a medio editar.
  async unsavedFiles(): Promise<CleanupTarget[]> {
    const dirs = await readdir(this.root, { withFileTypes: true }).catch((error) => {
      if (error.code === 'ENOENT') return []
      throw error
    })
    const targets: CleanupTarget[] = []
    for (const dir of dirs) {
      if (!dir.isDirectory() || !validId.test(dir.name)) continue
      try {
        const scanned = await scanEpisodeFolder(this.folder(dir.name))
        if (!scanned) continue
        if (!scanned.saved) {
          targets.push({ path: this.folder(dir.name), files: scanned.found.length, bytes: scanned.found.reduce((sum, file) => sum + file.size, 0) })
          continue
        }
        const episode = await this.load(dir.name)
        const used = new Set<string>()
        if (episode.song) {
          used.add(this.songPath(episode.id, episode.song.asset))
          if (episode.song.peaks) used.add(this.peaksPath(episode.id, episode.song.peaks))
        }
        for (const card of episode.cards) {
          if (card.audio) used.add(this.audioPath(episode.id, card.audio))
          if (card.image) used.add(this.imagePath(episode.id, card.image))
          if (card.video) used.add(this.videoPath(episode.id, card.video))
        }
        for (const file of scanned.found) if (!used.has(file.path)) targets.push({ path: file.path, files: 1, bytes: file.size })
      } catch {
        // Una carpeta que no se puede leer o un episodio ilegible quedan como están.
      }
    }
    return targets
  }

  // Envía a la Papelera lo que devuelve unsavedFiles. Si un envío falla, sigue con el resto y lo cuenta.
  async trashUnsaved(move: (path: string) => Promise<void>): Promise<CleanupReport> {
    const report: CleanupReport = { files: 0, bytes: 0, emptyFolders: 0, failed: 0 }
    for (const target of await this.unsavedFiles()) {
      try {
        await move(target.path)
        report.files += target.files
        report.bytes += target.bytes
        if (!target.files) report.emptyFolders++
      } catch {
        report.failed += Math.max(target.files, 1)
      }
    }
    return report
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

  async importSong(id: string, path: string): Promise<AudioAsset> {
    if ((await stat(path)).size > maxSongBytes) throw new Error('La canción es demasiado grande (más de 1 GiB).')
    const asset = await this.importFile(path, (item) => this.songPath(id, item))
    this.remember(id, this.songPath(id, asset))
    return asset
  }

  // Encargo 9: el sonido de una grabación de OBS, ya convertido a WAV en el editor, queda como canción del
  // episodio en song/, con extensión wav. Así el servidor, copySong, la limpieza al abrir y el modelo lo tratan
  // como cualquier canción, sin un tipo nuevo. El video de origen nunca llega aquí: ni se copia ni se mueve.
  // Tiene su propio tope (maxSongBytes) porque una canción entera pasa de lejos los 128 MB de un tramo. Se escribe
  // de una vez con 'wx' y, si la escritura falla, el archivo se borra: no queda una canción a medio escribir.
  async saveSongWav(id: string, name: string, bytes: ArrayBuffer): Promise<AudioAsset> {
    if (typeof name !== 'string' || !name.trim() || name.length > 255) throw new Error('El nombre de la canción no es válido.')
    if (!(bytes instanceof ArrayBuffer) || bytes.byteLength <= 44 || bytes.byteLength > maxSongBytes) {
      throw new Error('El sonido de la grabación es demasiado grande (más de 1 GiB) o está vacío.')
    }
    const wav = checkedWav(bytes, 'El sonido de la grabación no quedó como un WAV válido.')
    const asset = { id: randomUUID(), name, extension: 'wav' }
    const destination = this.songPath(id, asset)
    await mkdir(dirname(destination), { recursive: true })
    try {
      await writeFile(destination, wav, { flag: 'wx', flush: true })
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') await rm(destination, { force: true }).catch(() => {})
      throw error
    }
    this.remember(id, destination)
    return asset
  }

  // Guarda la forma de la onda ya calculada junto a la canción, con el mismo identificador.
  async saveSongPeaks(id: string, song: AudioAsset, bytes: ArrayBuffer): Promise<string> {
    if (!(bytes instanceof ArrayBuffer) || bytes.byteLength > 64 * 1024 * 1024) throw new Error('La forma de la onda es demasiado grande.')
    decodePeaks(bytes)
    const name = `${requireId(song.id)}.peaks`
    const destination = this.peaksPath(id, name)
    await mkdir(dirname(destination), { recursive: true })
    await writeFile(destination, Buffer.from(bytes), { flush: true })
    this.remember(id, destination)
    return name
  }

  async saveSongClip(id: string, range: SongRange, gain: number, bytes: ArrayBuffer): Promise<AudioAsset> {
    if (!range || !Number.isFinite(range.start) || !Number.isFinite(range.end)) throw new Error('El tramo no es válido.')
    if (!validGain(gain)) throw new Error('El volumen de la canción no es válido.')
    const asset = await this.writeClip(id, bytes, 'Tramo de la canción.wav')
    this.clipRanges.set(asset.id, clipKey(range, gain))
    this.remember(id, this.audioPath(id, asset))
    return asset
  }

  // Al pegar un guion se crea un episodio nuevo: la canción y su forma de onda pasan a su carpeta.
  async copySong(from: string, to: string, song: EpisodeSong) {
    if (!validSong(song)) throw new Error('La canción del episodio no es válida.')
    const files = [[this.songPath(from, song.asset), this.songPath(to, song.asset)]]
    if (song.peaks) files.push([this.peaksPath(from, song.peaks), this.peaksPath(to, song.peaks)])
    for (const [source, destination] of files) {
      await mkdir(dirname(destination!), { recursive: true })
      await copyFile(source!, destination!, constants.COPYFILE_EXCL)
      this.remember(to, destination!)
    }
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
    return this.writeClip(id, bytes, 'Extracto de la cita.wav')
  }

  private async writeClip(id: string, bytes: ArrayBuffer, name: string): Promise<AudioAsset> {
    if (!(bytes instanceof ArrayBuffer) || bytes.byteLength <= 44 || bytes.byteLength > maxClipBytes) {
      throw new Error('El tamaño del extracto está fuera de rango.')
    }
    const clip = checkedWav(bytes, 'El formato del extracto no es válido.')
    const asset = { id: randomUUID(), name, extension: 'wav' }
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
    return (await this.open(id)).episode
  }

  // Abre un episodio para el editor. Los tramos guardados con un tope más alto llegan acortados a 7 s y se listan
  // en shortened (identificadores de tarjeta) para que el editor regenere su WAV y pida guardar.
  async open(id: string): Promise<{ episode: Episode; shortened: string[] }> {
    const episode = JSON.parse(await readFile(join(this.folder(id), 'episode.json'), 'utf8')) as Episode
    const shortened = shortenLongRanges(episode?.cards).map((card) => card.id)
    validate(episode)
    if (episode.id !== id) throw new Error('El identificador del episodio no coincide con su carpeta.')
    return { episode, shortened }
  }

  // Comprueba que el WAV de un tramo sea el de ese tramo: mismo largo en muestras y, si se generó en esta sesión,
  // generado para ese mismo inicio y final y con el volumen actual de la canción.
  private async checkSongClip(episode: Episode, card: Episode['cards'][number]) {
    const { songRange, audio } = card
    if (!songRange || !audio || !episode.song) return
    const generated = this.clipRanges.get(audio.id)
    const mismatch = new Error('El audio de un tramo de la canción no corresponde a su inicio, su final o el volumen de la canción. Vuelve a guardar.')
    if (generated !== undefined && generated !== clipKey(songRange, episode.song.gain ?? 0)) throw mismatch
    if (audio.extension !== 'wav') throw mismatch
    const file = await open(this.audioPath(episode.id, audio), 'r')
    try {
      const header = Buffer.alloc(44)
      await file.read(header, 0, 44, 0)
      const channels = header.readUInt16LE(22)
      const rate = header.readUInt32LE(24)
      const frames = channels ? header.readUInt32LE(40) / (channels * 2) : 0
      const expected = Math.min(Math.round(songRange.end * rate), Math.round(episode.song.duration * rate)) - Math.round(songRange.start * rate)
      if (header.toString('ascii', 0, 4) !== 'RIFF' || !rate || Math.abs(frames - expected) > 1) throw mismatch
    } finally {
      await file.close()
    }
  }

  private async previous(id: string) {
    try {
      return JSON.parse(await readFile(join(this.folder(id), 'episode.json'), 'utf8')) as Episode
    } catch {
      return undefined
    }
  }

  // Después de guardar, borra la canción y la forma de onda que se reemplazaron y los WAV de tramos que ya no usa
  // ninguna tarjeta. Solo toca archivos de la canción o de tramos; el resto del audio queda como siempre.
  private async collect(episode: Episode, previous: Episode | undefined) {
    const kept = new Set<string>()
    if (episode.song) {
      kept.add(this.songPath(episode.id, episode.song.asset))
      if (episode.song.peaks) kept.add(this.peaksPath(episode.id, episode.song.peaks))
    }
    for (const card of episode.cards) if (card.audio) kept.add(this.audioPath(episode.id, card.audio))
    const candidates = new Set(this.pending.get(episode.id) ?? [])
    try {
      if (previous?.song) {
        candidates.add(this.songPath(episode.id, previous.song.asset))
        if (previous.song.peaks) candidates.add(this.peaksPath(episode.id, previous.song.peaks))
      }
      for (const card of previous?.cards ?? []) {
        if (card.songRange && card.audio) candidates.add(this.audioPath(episode.id, card.audio))
      }
    } catch {
      // Un episodio anterior ilegible no impide guardar el nuevo.
    }
    for (const path of candidates) {
      if (!kept.has(path)) await rm(path, { force: true }).catch(() => {})
    }
    this.pending.delete(episode.id)
  }

  async save(episode: Episode) {
    validate(episode)
    const directory = this.folder(episode.id)
    if (episode.song) {
      if (!(await stat(this.songPath(episode.id, episode.song.asset))).isFile()) throw new Error('Falta el archivo de la canción.')
    }
    for (const card of episode.cards) {
      if (card.audio && !(await stat(this.audioPath(episode.id, card.audio))).isFile()) {
        throw new Error('Falta el archivo de audio de una cita.')
      }
      await this.checkSongClip(episode, card)
      if (card.image && !(await stat(this.imagePath(episode.id, card.image))).isFile()) {
        throw new Error('Falta el archivo de imagen de una tarjeta.')
      }
      if (card.video && !(await stat(this.videoPath(episode.id, card.video))).isFile()) {
        throw new Error('Falta el archivo de video de una tarjeta.')
      }
    }
    const previous = await this.previous(episode.id)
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
    await this.collect(episode, previous)
  }
}
