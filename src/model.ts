export const kinds = {
  cover: 'Portada', quote: 'Cita', concept: 'Concepto', question: 'Pregunta', image: 'Imagen', video: 'Video', farewell: 'Despedida',
} as const
export const entranceEffects = {
  fade: 'Fundido', rise: 'Ascenso suave', reveal: 'Revelado lateral', editorial: 'Título por capas', gallery: 'Apertura de galería',
  apertura: 'Apertura', revelado: 'Revelado de copia',
} as const
// Efectos que solo tienen sentido en ciertas tarjetas (estudios/diseno-tarjetas/ESTUDIO.md, encargo 4).
export const effectKinds: Readonly<Partial<Record<keyof typeof entranceEffects, readonly string[]>>> = Object.freeze({
  editorial: ['cover'], apertura: ['cover'], gallery: ['image', 'video'], revelado: ['image', 'video'],
})
// Al destacar la frase de una cita. Una cita sin modo se dibuja subrayada, como antes del marcatexto.
export const highlightModes = { marker: 'Marcatexto', underline: 'Subrayar', expand: 'Ampliar frase' } as const
export type HighlightMode = keyof typeof highlightModes
// Marcos de pantalla completa. Solo existe la viñeta; un episodio sin marco no dibuja nada fuera de la tarjeta.
export const frames = { vineta: 'Marco de viñeta' } as const
// Variantes de la tarjeta de cita (estudios/diseno-tarjetas/ESTUDIO.md). Una cita sin variante se dibuja como Grafito.
export const quoteVariants = { grafito: 'Grafito', verso: 'Verso', pagina: 'Página', epigrafe: 'Epígrafe', cierre: 'Cierre' } as const
export type QuoteVariant = keyof typeof quoteVariants
// Opacidad del fondo (panel, halo, papel, velo o banda) cuando la cita no tiene una propia.
export const variantOpacity: Readonly<Record<QuoteVariant, number>> = Object.freeze({ grafito: 72, verso: 50, pagina: 80, epigrafe: 74, cierre: 80 })
// Ancho de cada variante en cqw con el ancho predeterminado del episodio (36). Escala con ese ajuste.
export const variantWidth: Readonly<Record<QuoteVariant, number>> = Object.freeze({ grafito: 34, verso: 37, pagina: 33, epigrafe: 40, cierre: 46 })
// Ícono que la despedida dibuja al final de su frase, en ocre, como una palabra más. Los episodios nuevos parten con
// compartir, que es lo que dice su frase; los guardados antes de que existiera no llevan ninguno.
export const farewellIcons = { share: 'Compartir', bell: 'Campana', hands: 'Manos', thumbs: 'Pulgar arriba', none: 'Sin ícono' } as const
export type FarewellIcon = keyof typeof farewellIcons
export const textOpacityRange = { min: 0, max: 100 } as const
export type PhotoFocus = 'left' | 'center' | 'right' | 'top' | 'bottom'

export type Kind = keyof typeof kinds
export type MiddleKind = Exclude<Kind, 'cover' | 'farewell'>
export type MediaAsset = { id: string; name: string; extension: string }
export type AudioAsset = MediaAsset
export type ImageAsset = MediaAsset
export type VideoAsset = MediaAsset
export type EntranceEffect = keyof typeof entranceEffects
export type CardLayout = { x: number; y: number; width: number; baseWidth: number }
export type QuoteHighlight = { start: number; end: number }
// Tramo de la canción del episodio, en segundos con una décima (encargo 5).
export type SongRange = { start: number; end: number }
// La canción del episodio, copiada una vez a su carpeta. peaks es el archivo con la forma de la onda ya calculada y
// duration su largo en segundos, para validar los tramos sin volver a decodificarla.
// gain: volumen de la canción en dB enteros de −12 a +24 (+12 hasta el encargo 9), uno solo para todo el episodio
// (encargo 6). Sin valor, 0.
export type EpisodeSong = { asset: AudioAsset; peaks?: string; duration: number; gain?: number }
export type Card = {
  id: string; kind: Kind; title: string; text: string; audio?: AudioAsset; image?: ImageAsset; video?: VideoAsset;
  coverEffect?: EntranceEffect; entranceEffect?: EntranceEffect; layout?: CardLayout; videoLayout?: CardLayout; textSize?: number;
  highlight?: QuoteHighlight;
  highlightMode?: HighlightMode;
  photoFocus?: PhotoFocus;
  opacity?: number;
  variant?: QuoteVariant;
  textOpacity?: number;
  songRange?: SongRange;
  farewellIcon?: FarewellIcon;
}
export function validHighlight(text: string, range: QuoteHighlight | undefined): range is QuoteHighlight {
  return !!range && Number.isInteger(range.start) && Number.isInteger(range.end) &&
    range.start >= 0 && range.end > range.start && range.end <= text.length && !!text.slice(range.start, range.end).trim()
}
export function quoteVariant(card: Card): QuoteVariant { return card.variant && Object.hasOwn(quoteVariants, card.variant) ? card.variant : 'grafito' }
export function quoteWidth(variant: QuoteVariant, size: number) {
  return Math.round(Math.min(layoutWidth.max, Math.max(layoutWidth.min, variantWidth[variant] * size / 36)) * 100) / 100
}
// Opacidad del fondo de una tarjeta: la propia, o la de su variante si es una cita, o la del episodio.
export function cardOpacity(card: Card, appearance: Appearance) {
  return card.opacity ?? (card.kind === 'quote' ? variantOpacity[quoteVariant(card)] : appearance.opacity)
}
export function farewellIcon(card: Card): FarewellIcon {
  return card.farewellIcon && Object.hasOwn(farewellIcons, card.farewellIcon) ? card.farewellIcon : 'none'
}
export function entranceEffect(card: Card): EntranceEffect { return card.entranceEffect ?? card.coverEffect ?? 'fade' }
export function companionCard(card: Card, appearance: Appearance): Card {
  return { id: card.id, kind: 'video', title: '', text: '', video: card.video, opacity: card.opacity,
    layout: card.videoLayout ?? { x: 4, y: 96, width: 27, baseWidth: appearance.size } }
}
export const layoutWidth = { min: 20, max: 65 } as const
// Ancho de la tarjeta sin posición propia, en cqw. Con el ancho predeterminado del episodio (36), la portada con
// Apertura mide 52 y la despedida 40, como en el estudio; escalan con ese ajuste.
export function standardWidth(card: Card, appearance: Appearance) {
  const scaled = (width: number) => Math.round(Math.min(layoutWidth.max, Math.max(layoutWidth.min, width * appearance.size / 36)) * 100) / 100
  if (card.kind === 'cover') return entranceEffect(card) === 'apertura' ? scaled(52) : Math.min(50, appearance.size + 12)
  if (card.kind === 'farewell') return scaled(40)
  if (card.kind === 'quote') return quoteWidth(quoteVariant(card), appearance.size)
  return appearance.size
}
export const textSizeRange = { min: 70, max: 180, step: 10 } as const
export type Appearance = { size: number; opacity: number; palette?: 'graphite' | 'paper' | 'night'; cameraOpening?: boolean; frame?: keyof typeof frames }
export type Episode = { version: 1; id: string; cards: Card[]; appearance: Appearance; song?: EpisodeSong }
export type EpisodeSummary = { id: string; title: string }
export type AudioState = 'idle' | 'loading' | 'playing' | 'paused' | 'ended' | 'error'
export type Cue = 'play' | 'pause'
export type Playback = 'audio' | 'video'
export type Action = 'next' | 'previous' | 'audio' | 'quote-audio' | 'visibility' | 'highlight'
export type Stage = {
  card: Card; appearance: Appearance; audioUrl: string | null; imageUrl: string | null;
  videoUrl: string | null; revision: number; hidden: boolean; companionVisible: boolean; highlighted: boolean;
}
export type SessionInfo = {
  active: boolean; url: string | null; serverError: string | null; connected: boolean;
  index: number; total: number; stage: Stage | null; audio: AudioState; playback: Playback | null; conflicts: string[];
}
export type OverlayMessage =
  | { type: 'stage'; stage: Stage | null }
  | { type: 'visibility'; revision: number; hidden: boolean }
  | { type: 'companion'; revision: number; shown: boolean }
  | { type: 'highlight'; revision: number; shown: boolean }
  | { type: 'cue'; revision: number; command: number; cue: Cue; playback: Playback }
export type AudioCue = Extract<OverlayMessage, { type: 'cue' }>
export type RemoteAddress = { name: string; address: string }
export type RemotePairing = { address: string; code: string }

// Lo que devuelve «Elegir canción» (encargo 9): un audio ya copiado a la carpeta del episodio, como siempre, o una
// grabación de video de la que el editor tiene que sacar el sonido. source es un código de un solo uso para leer
// ese archivo y nada más; name es el nombre visible que tendrá la canción (el del archivo, con extensión .wav).
export type SongChoice = { kind: 'audio'; asset: AudioAsset } | { kind: 'video'; source: string; name: string }

export interface MargenApi {
  create(): Promise<Episode>
  list(): Promise<EpisodeSummary[]>
  open(id: string): Promise<{ episode: Episode; shortened: string[] }>
  save(episode: Episode): Promise<void>
  deleteEpisode(id: string, dirty: boolean): Promise<boolean>
  importAudio(id: string): Promise<AudioAsset | null>
  importImage(id: string): Promise<ImageAsset | null>
  importVideo(id: string): Promise<VideoAsset | null>
  readAudio(id: string, asset: AudioAsset): Promise<Uint8Array>
  saveClip(id: string, bytes: ArrayBuffer): Promise<AudioAsset>
  importSong(id: string): Promise<SongChoice | null>
  saveSongWav(id: string, name: string, bytes: ArrayBuffer): Promise<AudioAsset>
  saveSongPeaks(id: string, song: AudioAsset, bytes: ArrayBuffer): Promise<string>
  saveSongClip(id: string, range: SongRange, gain: number, bytes: ArrayBuffer): Promise<AudioAsset>
  copySong(from: string, to: string, song: EpisodeSong): Promise<void>
  paste(): Promise<void>
  readScript(): Promise<string>
  start(episode: Episode): Promise<void>
  stop(): Promise<void>
  act(action: Action): Promise<void>
  session(): Promise<SessionInfo>
  onSession(callback: (info: SessionInfo) => void): void
  onLocalAudio(callback: (cue: AudioCue) => void): void
  reportLocalAudio(cue: AudioCue, state: AudioState): Promise<void>
  copyUrl(): Promise<void>
  remoteAddresses(): Promise<RemoteAddress[]>
  startRemote(address: string): Promise<RemotePairing>
  stopRemote(): Promise<void>
  setDirty(dirty: boolean): Promise<void>
  onSaveRequest(callback: (id: number) => void): void
  saveDone(id: number, saved: boolean): Promise<void>
  cleanupReport(): Promise<{ message: string; error: boolean } | null>
}

export const audioTypes: Readonly<Record<string, string>> = Object.freeze({
  mp3: 'audio/mpeg', wav: 'audio/wav', ogg: 'audio/ogg', opus: 'audio/ogg',
  flac: 'audio/flac', m4a: 'audio/mp4', aac: 'audio/aac', webm: 'audio/webm',
})
export const imageTypes: Readonly<Record<string, string>> = Object.freeze({
  jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif',
})
export const videoTypes: Readonly<Record<string, string>> = Object.freeze({ mp4: 'video/mp4', webm: 'video/webm' })

// Tope de un WAV de tramo o de extracto. La canción entera tiene el suyo, maxSongBytes.
export const maxClipBytes = 128 * 1024 * 1024
// Una canción de episodio puede ser larga (un WAV de 12 minutos ya pasa de 128 MiB), pero no ilimitada. Vive aquí
// y no en el almacén porque el editor también lo usa al escribir el WAV del sonido de un video (encargo 9).
export const maxSongBytes = 1024 * 1024 * 1024
