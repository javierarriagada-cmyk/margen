import { clearCard, positionCard, setCardVisibility, setFrame, setFrameQuote, setQuoteHighlight, setSpeakerPlaying, showCard, updateCardProgress } from './card.js'
import type { CardView } from './card.js'
import { audioTypes, cardOpacity as backgroundOpacity, companionCard, effectKinds, entranceEffect, farewellIcon, farewellLayout, kinds, quoteVariant, quoteVariants, standardWidth, textSizeRange, withFarewellLayout } from './model.js'
import { setupAudioEditor } from './audio-editor.js'
import { clock, extractSong, prepareSong, setupSongPanel, songClip } from './song-panel.js'
import { clipKey, gainLabel, leveledSong, maxRangeSeconds, replaceSong, songTargets } from './song.js'
import { enablePreviewLayout } from './preview-layout.js'
import { markEndScreen } from './end-screen-guides.js'
import { buildScript } from './script-import.js'
import type { GuionImportado, Propuesta } from './script-import.js'
import { newMiddleCard, scriptEpisodeCards } from './script-episode.js'
import { scriptFragments } from './script-html.js'
import type { Action, AudioAsset, AudioCue, AudioState, Card, EntranceEffect, Episode, EpisodeSong, FarewellIcon, FarewellLayout, Kind, MargenApi, MiddleKind, RemotePairing, SessionInfo, SongChoice, SongRange } from './model.js'

declare global { interface Window { margen: MargenApi } }

const api = window.margen
const get = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T
const button = (id: string) => get<HTMLButtonElement>(id)
const episodes = get<HTMLSelectElement>('episodes')
const titleInput = get<HTMLInputElement>('title')
const textInput = get<HTMLTextAreaElement>('text')
const preview = get('preview')
const previewOutput = get('preview-output')
const previewPrimary = get('preview-primary')
const previewCompanion = get('preview-companion')
const size = get<HTMLInputElement>('size')
const opacity = get<HTMLInputElement>('opacity')
const cardOpacity = get<HTMLInputElement>('card-opacity')
const textOpacity = get<HTMLInputElement>('text-opacity')
const remotePanel = get<HTMLDetailsElement>('remote-panel')
const remoteAddress = get<HTMLSelectElement>('remote-address')
let pairing: RemotePairing | null = null
let episode: Episode
let selected = 0
let dirty = false
let busy = false
let audioLocked = false
let session: SessionInfo | undefined
let previewCard: HTMLElement | null = null
// Marcas de los espacios de la pantalla final en la vista previa, para medir si la frase los invade (encargo 10).
let endScreenMarks: HTMLElement[] = []
let previewView: CardView | null = null
let linkedView: CardView | null = null
let attachedPreview: { audio: HTMLAudioElement; url: string } | null = null
let previewLoading = false
let localCue: AudioCue | null = null
const removedAudio = new Map<string, AudioAsset>()
// Tramo con que se generó el WAV de cada tarjeta con songRange; si no coincide, el WAV se regenera antes de guardar.
const clipKeys = new Map<string, string>()
const removedRanges = new Map<string, SongRange>()

const songPanel = setupSongPanel({
  episode: () => episode,
  changed: () => changed(),
  // La ficha se actualiza aunque haya otra acción en curso; si los WAV no se generan ahora, se generan al guardar o grabar.
  closed: () => { renderEditor(false); void run(async () => { await syncSongClips(); renderEditor(false) }) },
  regenerate: (progress) => syncSongClips(progress),
})

// Genera los WAV de los tramos que cambiaron de inicio, de final o de volumen. Se llama al cerrar el panel, al
// cambiar el volumen de la canción y antes de guardar o grabar: nunca se guarda un tramo con un WAV que no le
// corresponde. Dos llamadas a la vez (cerrar el panel mientras se ajusta el volumen) se hacen una después de otra.
let syncing: Promise<void> | null = null
function syncSongClips(progress?: (done: number, total: number) => void): Promise<void> {
  const next = (syncing ?? Promise.resolve()).catch(() => undefined).then(() => generateSongClips(progress))
  syncing = next
  next.then(() => { if (syncing === next) syncing = null }, () => { if (syncing === next) syncing = null })
  return next
}

function songCardName(card: Card) {
  return card.kind === 'cover' ? 'la portada' : `la cita ${episode.cards.filter((item) => item.kind === 'quote').indexOf(card) + 1}`
}

async function generateSongClips(progress?: (done: number, total: number) => void) {
  const song = episode.song
  if (!song) return
  const gain = song.gain ?? 0
  const stale = songTargets(episode.cards).filter((card) => card.songRange && (!card.audio || clipKeys.get(card.id) !== clipKey(card.songRange, gain)))
  if (!stale.length) return
  if (!progress) notice(`Generando el audio de ${stale.length === 1 ? 'un tramo' : `${stale.length} tramos`}…`)
  // Si falla uno, se sigue con los demás; el que falló conserva su WAV anterior y el episodio no se guarda hasta
  // que se genere bien.
  const failed: Card[] = []
  for (const [index, card] of stale.entries()) {
    progress?.(index + 1, stale.length)
    const range = { ...card.songRange! }
    try {
      const asset = await api.saveSongClip(episode.id, range, gain, await songClip(episode.id, song, range, gain))
      if (card.songRange?.start !== range.start || card.songRange?.end !== range.end || episode.song !== song || (song.gain ?? 0) !== gain) continue
      card.audio = asset
      clipKeys.set(card.id, clipKey(range, gain))
      removedAudio.delete(card.id)
    } catch {
      failed.push(card)
    }
  }
  if (!progress) notice(dirty ? 'Cambios sin guardar.' : '')
  if (failed.length) {
    throw new Error(`No se pudo generar el audio de ${failed.map(songCardName).join(', ')}. Se conserva el último guardado; vuelve a intentarlo.`)
  }
}

const audioEditor = setupAudioEditor({
  lock: (locked) => { audioLocked = locked; if (locked) stopAttachedPreview(); updateControls() },
  remove: removeAssignedAudio,
  use: async (bytes) => {
    assignAudio(await api.saveClip(episode.id, bytes))
    notice('Extracto asignado a la cita. Guarda el episodio para conservar el cambio.')
  },
})

const fields: Record<Kind, [string, string]> = {
  cover: ['Título', 'Subtítulo'], quote: ['Autor o fuente (opcional)', 'Texto de la cita'],
  concept: ['Concepto', 'Desarrollo (opcional)'], question: ['Pregunta', 'Contexto (opcional)'],
  image: ['Título (opcional)', 'Pie de imagen (opcional)'],
  video: ['Título (opcional)', 'Pie de video (opcional)'],
  farewell: ['Despedida', 'Mensaje (opcional)'],
}
const audioLabels: Record<AudioState, string> = {
  idle: 'Listo para reproducir.', loading: 'Abriendo el extracto…', playing: 'Reproduciendo el extracto.',
  paused: 'Audio en pausa.', ended: 'Extracto terminado. La cita sigue visible.', error: 'No se pudo reproducir. Verifica el archivo y que la fuente esté visible en OBS.',
}

function current() { return episode.cards[selected] }

function notice(message = '', error = false) {
  get('notice').textContent = message
  get('notice').classList.toggle('error', error)
}

function selectedQuoteText() {
  return textInput.value.slice(textInput.selectionStart, textInput.selectionEnd)
}

function updateHighlightControl() {
  button('set-highlight').disabled = textInput.disabled || !selectedQuoteText().trim()
}

function updateControls() {
  const active = session?.active ?? false
  const editing = !active && !busy && !audioLocked
  for (const control of document.querySelectorAll<HTMLInputElement | HTMLButtonElement | HTMLSelectElement>(
    '#library button, #library select, #edit input, #edit textarea, #edit button, #edit select',
  )) if (!control.closest('#audio-tools')) control.disabled = !editing
  button('save').disabled = !editing || !dirty
  button('start').disabled = !editing
  button('stop').disabled = busy
  button('up').disabled = !editing || selected <= 1
  button('down').disabled = !editing || selected >= episode.cards.length - 2
  button('previous').disabled = busy || !session || session.index === 0
  button('next').disabled = busy || !session || session.index >= session.total - 1
  const playable = session?.stage?.card
  button('play').disabled = busy || !!session?.stage?.hidden || (!playable?.audio && !playable?.video)
  button('play-quote-audio').disabled = button('play').disabled
  button('toggle-visibility').disabled = busy || !session?.stage
  button('toggle-highlight').disabled = busy || !playable?.highlight || !!session?.stage?.hidden
  button('remote-start').disabled = busy || !active || !remoteAddress.value
  button('remote-stop').disabled = busy || !pairing
  remoteAddress.disabled = busy
  updateHighlightControl()
  button('delete-episode').disabled = !editing || episodes.value !== episode.id
  previewOutput.classList.toggle('layout-enabled', editing)
  if (previewCard?.hasAttribute('data-preview-movable')) previewCard.tabIndex = editing ? 0 : -1
  if (linkedView?.node.hasAttribute('data-preview-movable')) linkedView.node.tabIndex = editing ? 0 : -1
  get('layout-tools').hidden = active
  button('reset-layout').disabled = !editing || !current().layout
  const textSize = current().textSize ?? 100
  get('text-size-tools').hidden = active
  get('text-size-value').textContent = `${textSize} %`
  button('text-smaller').disabled = !editing || textSize <= textSizeRange.min
  button('text-larger').disabled = !editing || textSize >= textSizeRange.max
  for (const view of [previewView, linkedView]) {
    if (!view?.speaker) continue
    view.speaker.disabled = active ? busy : !editing || previewLoading
    const media = view.video ?? attachedPreview?.audio
    const playing = active ? session?.playback === (view.video ? 'video' : 'audio') &&
      (session?.audio === 'playing' || session?.audio === 'loading') : !!media && !media.paused
    setSpeakerPlaying(view.speaker, playing, !!view.video)
  }
}

// El proceso principal necesita saber si hay cambios para preguntar al cerrar la ventana.
function setDirty(value: boolean) {
  dirty = value
  void api.setDirty(value).catch(() => {})
}

function changed() {
  setDirty(true)
  notice('Cambios sin guardar.')
  updateControls()
}

function assignAudio(asset: AudioAsset) {
  const card = current()
  // Un audio propio reemplaza al tramo de la canción.
  delete card.songRange
  clipKeys.delete(card.id)
  removedRanges.delete(card.id)
  card.audio = asset
  removedAudio.delete(card.id)
  changed()
  renderEditor(false)
}

function removeAssignedAudio() {
  const card = current()
  if (card.songRange) {
    removedRanges.set(card.id, card.songRange)
    removedAudio.delete(card.id)
    delete card.songRange
    delete card.audio
    changed()
    renderEditor(false)
    notice('Tramo quitado. Guarda el episodio para conservar el cambio.')
    button('undo-audio').focus()
    return
  }
  if (!card.audio) return
  removedAudio.set(card.id, card.audio)
  delete card.audio
  changed()
  renderEditor(false)
  notice('Audio eliminado de la cita. Guarda el episodio para conservar el cambio.')
  button('undo-audio').focus()
}

function action(id: string, work: () => Promise<void>) {
  button(id).addEventListener('click', () => { void run(work) })
}

async function run(work: () => Promise<void>) {
  if (busy || audioLocked || !episode) return
  busy = true
  updateControls()
  try { await work() } catch (error) {
    notice((error as Error).message.replace(/^Error invoking remote method '.*?': Error: /, ''), true)
  } finally {
    busy = false
    updateControls()
  }
}

async function refreshEpisodes() {
  const summaries = await api.list()
  episodes.replaceChildren(new Option('Episodio nuevo', ''), ...summaries.map(({ id, title }) => new Option(title, id)))
  episodes.value = summaries.some((item) => item.id === episode.id) ? episode.id : ''
}

function label(card: Card) {
  return card.title.trim() || card.image?.name || card.video?.name || (card.kind === 'quote' ? card.text.trim() : '') || 'Sin título'
}

function listCards(rebuild = true) {
  const cards = get('cards')
  if (rebuild) {
    cards.replaceChildren(...episode.cards.map((card, index) => {
      const row = document.createElement('li')
      const control = document.createElement('button')
      const kind = document.createElement('small')
      // La variante de cada cita a la vista, para leer la secuencia sin abrirlas.
      kind.textContent = card.kind === 'quote' ? `${kinds.quote} · ${quoteVariants[quoteVariant(card)]}` : kinds[card.kind]
      control.append(kind, document.createElement('strong'))
      control.type = 'button'
      control.setAttribute('aria-current', String(index === selected))
      control.addEventListener('click', () => {
        selected = index
        renderEditor(false)
      })
      row.append(control)
      return row
    }))
  }
  const rows = cards.querySelectorAll('button')
  rows.forEach((row, index) => {
    row.setAttribute('aria-current', String(index === selected))
    row.querySelector('strong')!.textContent = label(episode.cards[index])
  })
  get('episode-label').textContent = episode.cards[0].title.trim() || 'Episodio sin título'
}

function checkFit() {
  // La portada con Apertura y la despedida no tienen caja: su texto solo desborda si se sale de la pantalla.
  // Medirlas como caja avisaba siempre, porque las palabras del título salen de sus renglones apretados.
  if (previewCard && (previewCard.classList.contains('cover-apertura') || previewCard.classList.contains('telon'))) {
    // Se mide cada parte y no la tarjeta: con su alto máximo, lo que no cabe cae fuera de ella sin agrandarla.
    const screen = previewOutput.getBoundingClientRect()
    // En la pantalla final la frase crece hacia arriba y hacia abajo desde el centro del círculo, así que también
    // desborda si sale por arriba o si pisa uno de los dos espacios de YouTube: ahí la taparía el video o el botón.
    const endScreen = previewCard.classList.contains('pantalla-final')
    const slots = endScreen ? endScreenMarks.map(slot => slot.getBoundingClientRect()) : []
    get('overflow').hidden = [...previewCard.children].every(part => {
      if (part.classList.contains('preview-resize')) return true
      const box = part.getBoundingClientRect()
      if (!box.width && !box.height) return true
      const inside = box.bottom <= screen.bottom + 1 && box.right <= screen.right + 1 &&
        (!endScreen || (box.top >= screen.top - 1 && box.left >= screen.left - 1))
      return inside && slots.every(slot => box.right <= slot.left + 1 || box.left >= slot.right - 1 ||
        box.bottom <= slot.top + 1 || box.top >= slot.bottom - 1)
    })
    return
  }
  // En las citas recorta y mide el cuerpo: el halo, el velo o la banda pueden salir de la caja a propósito.
  const box = previewCard?.querySelector<HTMLElement>('.card-fit') ?? previewCard
  get('overflow').hidden = !box || box.scrollHeight <= box.clientHeight + 1
}

function renderPreview(animated = false) {
  stopAttachedPreview()
  clearCard(previewCompanion, animated)
  linkedView = null
  const stage = session?.active ? session.stage : null
  const card = stage?.card ?? current()
  const imageUrl = card.image ? `/images/${episode.id}/${card.image.id}.${card.image.extension}` : null
  const videoUrl = card.video ? `/videos/${episode.id}/${card.video.id}.${card.video.extension}` : null
  const view = showCard(previewPrimary, card, stage?.appearance ?? episode.appearance, {
    animated, imageUrl, videoUrl, highlighted: stage ? stage.highlighted : !!card.highlight,
  })
  previewView = view
  previewCard = view.node
  // Los espacios de la pantalla final se marcan solo mientras se edita; en grabación la vista previa copia a OBS.
  endScreenMarks = stage ? [] : markEndScreen(view.node.parentElement, card)
  // El marco del episodio, debajo de la tarjeta, como en OBS.
  setFrame(preview, stage?.appearance ?? episode.appearance, false)
  setFrameQuote(preview, card.kind === 'quote' && !stage?.hidden)
  if (view.image) {
    view.image.addEventListener('load', checkFit)
    view.image.addEventListener('error', () => {
      if (view === previewView) notice('No se pudo abrir esta imagen. Prueba con un archivo JPG, PNG, WebP o GIF.', true)
    })
  }
  if (view.video) preparePreviewVideo(view, view.video, !!stage)
  if (view.speaker) {
    view.speaker.addEventListener('click', () => {
      if (stage) void run(() => api.act(view.video ? 'audio' : 'quote-audio'))
      else if (view.video) void togglePreviewVideo(view.video)
      else if (card.audio) void toggleAttachedPreview(view, card.audio)
    })
  }
  if (!stage) makeMovable(view.node)
  renderCompanion(card, !!stage, stage ? stage.companionVisible : true, animated)
  checkFit()
  updateControls()
}

function makeMovable(node: HTMLElement) {
  node.setAttribute('data-preview-movable', '')
  node.setAttribute('aria-describedby', 'layout-help')
  const handle = document.createElement('span')
  handle.className = 'preview-resize'
  handle.setAttribute('aria-hidden', 'true')
  node.append(handle)
}

function renderCompanion(card: Card, presenting: boolean, shown: boolean, animated: boolean) {
  if (!shown || card.kind !== 'quote' || !card.video) {
    if (linkedView) {
      linkedView.video?.pause()
      linkedView = null
      clearCard(previewCompanion, animated)
    }
    return
  }
  if (linkedView) return
  const asset = card.video
  const view = showCard(previewCompanion, companionCard(card, episode.appearance), episode.appearance, {
    videoUrl: `/videos/${episode.id}/${asset.id}.${asset.extension}`, animated,
  })
  linkedView = view
  view.node.dataset.linkedVideo = ''
  if (view.video) preparePreviewVideo(view, view.video, presenting)
  view.speaker?.addEventListener('click', () => {
    if (presenting) void run(() => api.act('audio'))
    else if (view.video) void togglePreviewVideo(view.video)
  })
  if (!presenting) makeMovable(view.node)
}

function preparePreviewVideo(view: CardView, video: HTMLVideoElement, presenting: boolean) {
  video.muted = presenting && !!session?.connected
  video.addEventListener('loadedmetadata', checkFit)
  video.addEventListener('timeupdate', () => updateCardProgress(view, video))
  const report = (state: AudioState) => {
    if (localCue?.playback === 'video' && (previewView === view || linkedView === view) && !session?.connected) {
      void api.reportLocalAudio(localCue, state).catch(() => {})
    }
  }
  video.addEventListener('ended', () => { report('ended'); updateControls() })
  video.addEventListener('error', () => {
    report('error')
    if (!presenting && (previewView === view || linkedView === view)) notice('No se pudo abrir el video. Usa un MP4 con H.264 o un WebM compatible.', true)
  })
  for (const name of ['play', 'pause']) video.addEventListener(name, updateControls)
}

async function togglePreviewVideo(video: HTMLVideoElement) {
  if (!video.paused) { video.pause(); return }
  attachedPreview?.audio.pause()
  try {
    if (video.ended) video.currentTime = 0
    await video.play()
  } catch {
    notice('No se pudo reproducir el video.', true)
  }
}

function stopAttachedPreview() {
  previewView?.video?.pause()
  linkedView?.video?.pause()
  localCue = null
  previewLoading = false
  if (!attachedPreview) return
  const { audio, url } = attachedPreview
  attachedPreview = null
  audio.pause()
  URL.revokeObjectURL(url)
}

function loadPreviewAudio(view: CardView, asset: AudioAsset, bytes: Uint8Array) {
  const url = URL.createObjectURL(new Blob([new Uint8Array(bytes)], { type: audioTypes[asset.extension] }))
  const audio = new Audio(url)
  attachedPreview = { audio, url }
  audio.addEventListener('timeupdate', () => updateCardProgress(view, audio))
  return audio
}

async function toggleAttachedPreview(view: CardView, asset: AudioAsset) {
  if (previewView !== view || busy || audioLocked || session?.active || previewLoading) return
  linkedView?.video?.pause()
  try {
    if (!attachedPreview) {
      previewLoading = true
      updateControls()
      const bytes = await api.readAudio(episode.id, asset)
      if (!previewLoading || view !== previewView || audioLocked) return
      const audio = loadPreviewAudio(view, asset, bytes)
      for (const name of ['play', 'pause', 'ended']) audio.addEventListener(name, updateControls)
    }
    const audio = attachedPreview?.audio
    if (!audio) return
    if (audio.paused) await audio.play()
    else audio.pause()
  } catch {
    if (view === previewView) {
      stopAttachedPreview()
      notice('No se pudo escuchar el audio de la cita.', true)
    }
  } finally {
    if (view === previewView) {
      previewLoading = false
      updateControls()
    }
  }
}

async function playLocalCue(cue: AudioCue) {
  const stage = session?.stage
  const view = cue.playback === 'video' && stage?.card.kind === 'quote' ? linkedView : previewView
  if (!stage || (!stage.card.audio && !stage.card.video) || !view || session?.connected || stage.revision !== cue.revision) return
  localCue = cue
  const report = (state: AudioState) => {
    if (localCue === cue) void api.reportLocalAudio(cue, state).catch(() => {})
  }
  if (cue.cue === 'pause') {
    if (cue.playback === 'video') view.video?.pause()
    else attachedPreview?.audio.pause()
    report('paused')
    return
  }

  try {
    if (cue.playback === 'video') attachedPreview?.audio.pause()
    else { linkedView?.video?.pause(); previewView?.video?.pause() }
    let audio: HTMLMediaElement | undefined = (cue.playback === 'video' ? view.video : attachedPreview?.audio) ?? undefined
    if (cue.playback === 'audio' && stage.card.audio && (!audio || audio.error)) {
      if (attachedPreview) URL.revokeObjectURL(attachedPreview.url)
      attachedPreview = null
      const asset = stage.card.audio
      const bytes = await api.readAudio(episode.id, asset)
      if (localCue !== cue) return
      audio = loadPreviewAudio(view, asset, bytes)
      const reportPlayback = (state: AudioState) => {
        if (localCue?.playback === 'audio' && attachedPreview?.audio === audio) void api.reportLocalAudio(localCue, state).catch(() => {})
      }
      audio.addEventListener('ended', () => reportPlayback('ended'))
      audio.addEventListener('error', () => reportPlayback('error'))
    }
    if (!audio) { report('error'); return }
    if (audio.error) audio.load()
    if (audio.ended) audio.currentTime = 0
    await audio.play()
    report('playing')
  } catch {
    report('error')
  }
}

enablePreviewLayout(previewOutput, (node, layout, commit) => {
  const card = current()
  const property = node.hasAttribute('data-linked-video') ? 'videoLayout' : 'layout'
  const width = property === 'layout' ? standardWidth(card, episode.appearance) : episode.appearance.size
  const custom = { ...layout, baseWidth: card[property]?.baseWidth ?? width }
  positionCard(node, custom)
  if (!commit) return
  const previous = card[property]
  card[property] = custom
  if (!previous || !dirty) changed()
  checkFit()
})

function appearanceValues() {
  const card = current()
  // En una cita sin opacidad propia el deslizador parte de la cifra de su variante.
  cardOpacity.value = String(backgroundOpacity(card, episode.appearance))
  get('card-opacity-value').textContent = `${cardOpacity.value} %`
  button('inherit-opacity').hidden = card.opacity === undefined
  button('inherit-opacity').textContent = card.kind === 'quote' ? 'Usar la opacidad de la variante' : 'Usar la opacidad del episodio'
  get('variant-field').hidden = card.kind !== 'quote'
  get<HTMLSelectElement>('variant').value = quoteVariant(card)
  get('text-opacity-field').hidden = card.kind !== 'quote'
  textOpacity.value = String(card.textOpacity ?? 100)
  get('text-opacity-value').textContent = `${textOpacity.value} %`
  get<HTMLSelectElement>('palette').value = episode.appearance.palette ?? 'graphite'
  get<HTMLInputElement>('camera-opening').checked = !!episode.appearance.cameraOpening
  get<HTMLInputElement>('frame').checked = episode.appearance.frame === 'vineta'
  size.value = String(episode.appearance.size)
  opacity.value = String(episode.appearance.opacity)
  get('size-value').textContent = `${size.value} %`
  get('opacity-value').textContent = `${opacity.value} %`
}

function renderEditor(rebuild = true) {
  const card = current()
  const [titleLabel, textLabel] = fields[card.kind]
  get('edit-heading').textContent = kinds[card.kind]
  get('title-label').textContent = titleLabel
  get('text-label').textContent = textLabel
  titleInput.value = card.title
  textInput.value = card.text
  get('quote-highlight-tools').hidden = card.kind !== 'quote'
  // Una cita sin modo guardado se dibuja subrayada, como antes del marcatexto.
  get<HTMLSelectElement>('highlight-mode').value = card.highlightMode ?? 'underline'
  button('clear-highlight').hidden = !card.highlight
  get('order').hidden = card.kind === 'cover' || card.kind === 'farewell'
  const songCard = (card.kind === 'cover' || card.kind === 'quote') && !!episode.song
  get('audio-field').hidden = card.kind !== 'quote' && !(card.kind === 'cover' && songCard)
  get('audio-label').textContent = card.kind === 'cover' ? 'Audio de la portada' : 'Audio del extracto'
  get('image-field').hidden = card.kind !== 'image'
  get<HTMLSelectElement>('photo-focus').value = card.photoFocus ?? ''
  for (const effect of ['editorial', 'apertura', 'gallery', 'revelado'] as const) {
    get(`${effect}-option`).hidden = !effectKinds[effect]!.includes(card.kind)
  }
  get('episode-style').hidden = card.kind !== 'cover'
  get('image-name').textContent = card.image?.name ?? 'Sin imagen'
  button('import-image').textContent = card.image ? 'Cambiar imagen' : 'Importar imagen'
  button('remove-image').hidden = !card.image
  get('video-field').hidden = card.kind !== 'video' && card.kind !== 'quote'
  get('video-field-label').textContent = card.kind === 'quote' ? 'Video asociado (opcional)' : 'Video de la tarjeta'
  get('video-guide').hidden = card.kind !== 'quote' || !card.video
  get('video-name').textContent = card.video?.name ?? 'Sin video'
  button('import-video').textContent = card.video ? 'Cambiar video' : 'Importar video'
  button('remove-video').hidden = !card.video
  button('restore-video-layout').hidden = card.kind !== 'quote' || !card.video
  get('entrance-effect-field').hidden = !['cover', 'image', 'video'].includes(card.kind)
  get('farewell-icon-field').hidden = card.kind !== 'farewell'
  get('farewell-layout-field').hidden = card.kind !== 'farewell'
  get<HTMLSelectElement>('farewell-layout').value = farewellLayout(card)
  get('farewell-layout-help').hidden = card.kind !== 'farewell' || farewellLayout(card) !== 'pantalla-final'
  get<HTMLSelectElement>('farewell-icon').value = farewellIcon(card)
  get<HTMLSelectElement>('entrance-effect').value = entranceEffect(card)
  button('paste-text').hidden = card.kind !== 'quote'
  get('audio-name').textContent = card.songRange
    ? `Tramo de la canción · ${clock(card.songRange.start)} a ${clock(card.songRange.end)}`
    : card.audio?.name ?? (songCard ? 'Sin tramo de la canción' : 'Sin audio')
  button('remove-audio').hidden = !card.audio && !card.songRange
  button('remove-audio').textContent = card.songRange ? 'Quitar tramo' : 'Eliminar audio'
  button('undo-audio').hidden = Boolean(card.audio || card.songRange) || !(removedAudio.has(card.id) || removedRanges.has(card.id))
  // En una tarjeta con tramo, «Ajustar en la canción» reemplaza a «Recortar audio». La portada solo toma tramos.
  button('trim-clip').hidden = !card.audio || !!card.songRange
  button('adjust-song').hidden = !songCard
  button('record-clip').hidden = card.kind === 'cover'
  button('import').hidden = card.kind === 'cover'
  button('import').textContent = card.audio ? 'Cambiar audio' : 'Importar audio'
  renderSongField()
  audioEditor.clearMessage()
  listCards(rebuild)
  appearanceValues()
  renderPreview()
  updateControls()
}

function renderSongField() {
  const song = episode.song
  const targets = songTargets(episode.cards)
  const marked = targets.filter((card) => card.songRange).length
  get('song-name').textContent = song ? `${song.asset.name} · ${clock(song.duration)}` : 'Sin canción. Cada cita y la portada pueden tomar un tramo de ella.'
  get('song-summary').hidden = !song
  get('song-summary').textContent = `${marked} de ${targets.length} tarjetas con tramo`
  button('open-song').hidden = !song
  button('choose-song').textContent = song ? 'Cambiar canción' : 'Elegir canción'
}

function openSongPanel(cardId?: string) {
  if (!episode.song || songPanel.isOpen) return
  stopAttachedPreview()
  void songPanel.open(episode, cardId)
}

async function chooseSong() {
  const marked = episode.cards.filter((card) => card.songRange)
  if (episode.song && marked.length && !window.confirm(`Cambiar la canción quita los tramos de ${marked.length === 1 ? 'una tarjeta' : `${marked.length} tarjetas`}. ¿Seguir?`)) return
  const choice = await api.importSong(episode.id)
  if (!choice) return
  // replaceSong cambia el episodio solo si la canción nueva quedó lista; si algo falla, se conservan la canción y
  // los tramos anteriores.
  const cleared = await replaceSong(episode, () => loadChosenSong(choice))
  for (const card of cleared) clipKeys.delete(card.id)
  removedRanges.clear()
  changed()
  renderEditor(false)
  notice(`Canción lista, nivelada en ${gainLabel(episode.song?.gain ?? 0)}. Pulsa Marcar tramos para cortarla por tarjeta y guarda el episodio para conservarla.`)
}

// Prepara la canción elegida sin tocar el episodio: si es un video, saca su sonido (encargo 9); después calcula la
// forma de la onda y el volumen nivelado con que parte.
async function loadChosenSong(choice: SongChoice): Promise<EpisodeSong> {
  let asset: AudioAsset
  if (choice.kind === 'video') {
    notice('Sacando el sonido del video…')
    asset = await extractSong(choice.source, (bytes) => api.saveSongWav(episode.id, choice.name, bytes))
  } else asset = choice.asset
  notice('Leyendo la canción y calculando la forma de la onda…')
  let prepared: Awaited<ReturnType<typeof prepareSong>>
  try { prepared = await prepareSong(episode.id, asset) } catch {
    throw new Error('No se pudo leer la canción. Prueba con un archivo MP3, WAV, OGG, FLAC o M4A.')
  }
  const peaks = await api.saveSongPeaks(episode.id, asset, prepared.peaks)
  return leveledSong(asset, peaks, prepared.duration, prepared.values)
}

function renderSession(info: SessionInfo) {
  const stageChanged = session?.stage?.revision !== info.stage?.revision || session?.active !== info.active
  const destinationChanged = session?.connected !== info.connected
  const previousHidden = session?.stage?.hidden
  session = info
  if (!info.active && pairing) showPairing(null)
  if (!info.active) remotePanel.open = false
  get('library').hidden = info.active
  get('edit').hidden = info.active
  get('record').hidden = !info.active
  button('start').hidden = info.active
  button('save').hidden = info.active
  button('stop').hidden = !info.active
  get('url').textContent = info.url ?? 'Salida no disponible'
  button('copy').disabled = !info.url
  const connection = get('connection-state')
  connection.classList.toggle('connected', info.connected)
  connection.textContent = info.connected ? 'Fuente conectada' : 'En espera'
  if (info.serverError) get('connection-help').textContent = info.serverError
  if (info.active && info.stage) {
    const card = info.stage.card
    get('position').textContent = `Tarjeta ${info.index + 1} de ${info.total}`
    get('record-heading').textContent = kinds[card.kind]
    button('toggle-visibility').textContent = info.stage.hidden ? 'Mostrar tarjeta ↑' : 'Ocultar tarjeta ↑'
    const highlight = button('toggle-highlight')
    highlight.hidden = !card.highlight
    highlight.textContent = card.highlightMode === 'expand'
      ? (info.stage.highlighted ? 'Volver al verso' : 'Ampliar frase')
      : (info.stage.highlighted ? 'Quitar resaltado' : 'Resaltar frase')
    get('record-title').textContent = card.kind === 'quote' ? card.text : card.title || card.image?.name || card.video?.name || ''
    get('record-audio').hidden = !card.audio && !card.video
    button('play-quote-audio').hidden = !card.audio || !card.video
    button('play-quote-audio').textContent = info.playback === 'audio' && (info.audio === 'playing' || info.audio === 'loading') ?
      'Pausar audio de la cita' : 'Escuchar audio de la cita'
    const media = card.video ? 'video' : 'audio'
    const state = card.video && info.playback === 'audio' ? 'idle' : info.audio
    button('play').textContent = {
      playing: `Pausar ${media}`, loading: `Pausar ${media}`, paused: `Continuar ${media}`, ended: `Repetir ${card.video ? 'video' : 'extracto'}`,
      error: `Reintentar ${media}`, idle: `Reproducir ${media}`,
    }[state]
    get('play-state').textContent = card.video ? {
      idle: 'Listo para reproducir.', loading: 'Abriendo el video…', playing: 'Reproduciendo el video.',
      paused: 'Video en pausa.', ended: 'Video terminado.', error: 'No se pudo reproducir el video. Revisa el archivo y la Fuente de navegador.',
    }[state] : !info.connected && info.audio === 'error' ? 'No se pudo reproducir el audio. Revisa el archivo adjunto.' : audioLabels[info.audio]
    get('audio-destination').textContent = info.connected ? 'Salida de audio: mezclador de OBS.' : 'Salida de audio: este equipo. Conecta la Fuente de navegador para enviarlo a OBS.'
    get('conflicts').hidden = info.conflicts.length === 0
    get('conflicts').textContent = `Atajos ocupados por otra aplicación: ${info.conflicts.join(', ')}.`
  }
  const repaint = stageChanged || (info.active && destinationChanged)
  if (stageChanged && previousHidden) {
    clearCard(previewPrimary, false)
    clearCard(previewCompanion, false)
  }
  if (repaint) renderPreview(info.active && stageChanged)
  else if (info.stage) renderCompanion(info.stage.card, true, info.stage.companionVisible, true)
  if (info.stage && previewView) setQuoteHighlight(previewView, info.stage.highlighted)
  setCardVisibility(previewOutput, !info.stage?.hidden, !repaint)
  if (info.stage) setFrameQuote(preview, info.stage.card.kind === 'quote' && !info.stage.hidden)
  const video = linkedView?.video ?? previewView?.video
  if (info.active && info.connected && video) {
    if (info.playback === 'video' && info.audio === 'playing') {
      if (video.ended) video.currentTime = 0
      if (video.paused) void video.play().catch(() => {})
    } else {
      video.pause()
      if (info.audio === 'ended' && Number.isFinite(video.duration)) video.currentTime = video.duration
    }
  }
  updateControls()
}

async function switchEpisode(id: string) {
  if (dirty && !window.confirm('Hay cambios sin guardar. ¿Quieres descartarlos y cambiar de episodio?')) {
    episodes.value = [...episodes.options].some((option) => option.value === episode.id) ? episode.id : ''
    return
  }
  let next: Episode
  let shortened: string[] = []
  try {
    if (id) ({ episode: next, shortened } = await api.open(id))
    else next = await api.create()
  } catch (error) {
    episodes.value = [...episodes.options].some((option) => option.value === episode.id) ? episode.id : ''
    throw error
  }
  loadEditorEpisode(next, id, shortened)
}

// shortened: tarjetas cuyo tramo se guardó con un tope más alto y llegó acortado a inicio + 7 s. Su WAV sigue
// siendo el largo, así que no entra en clipKeys: se regenera al cerrar el panel, al guardar o al grabar.
function loadEditorEpisode(next: Episode, id = '', shortened: string[] = []) {
  episode = next
  selected = 0
  setDirty(false)
  removedAudio.clear()
  removedRanges.clear()
  clipKeys.clear()
  // Un tramo guardado trae su WAV: el almacén ya comprobó que corresponden.
  for (const card of episode.cards) {
    if (card.songRange && card.audio && !shortened.includes(card.id)) clipKeys.set(card.id, clipKey(card.songRange, episode.song?.gain ?? 0))
  }
  episodes.value = id
  const cut = episode.cards.filter((card) => shortened.includes(card.id))
  if (cut.length) {
    setDirty(true)
    notice(`${cut.length === 1 ? 'Tramo acortado' : 'Tramos acortados'} a ${maxRangeSeconds} s: ${cut.map(songCardName).join(', ')}. Guarda el episodio para conservar el cambio.`)
  } else notice()
  renderEditor()
}

const missingScript = 'No encontré texto en rojo en lo que copiaste. Copia el guion desde Google Docs con Ctrl+A y Ctrl+C.'

// Muestra lo que se detectó antes de crear nada: la interpretación del guion puede fallar
// en un caso raro y es más fácil desmarcar una cita aquí que borrar tarjetas después.
// Devuelve las citas marcadas, en orden, o null si se cancela.
function reviewScript(script: GuionImportado): Promise<Propuesta[] | null> {
  const dialog = get<HTMLDialogElement>('script-review')
  const create = button('script-create')
  get('script-title').textContent = script.titulo || 'Sin título'
  const boxes: HTMLInputElement[] = []
  get('script-quotes').replaceChildren(...script.citas.map((cita) => {
    const row = document.createElement('li')
    const label = document.createElement('label')
    const box = document.createElement('input')
    const text = document.createElement('span')
    box.type = 'checkbox'
    // Las repetidas parten desmarcadas porque casi siempre son el verso que se vuelve a citar
    // para comentarlo; quedan a la vista por si Javier sí quiere esa tarjeta.
    box.checked = !cita.repetida
    text.textContent = cita.texto
    label.append(box, text)
    if (cita.repetida) {
      const tag = document.createElement('span')
      tag.className = 'repeated'
      tag.textContent = 'repetida'
      label.append(tag)
    }
    boxes.push(box)
    row.append(label)
    return row
  }))
  const count = () => {
    const marked = boxes.filter((box) => box.checked).length
    get('script-count').textContent = `Citas · ${marked} de ${boxes.length} marcadas`
    create.disabled = marked === 0
  }
  for (const box of boxes) box.addEventListener('change', count)
  count()
  get('script-notes').replaceChildren(...script.avisos.map((aviso) => {
    const item = document.createElement('li')
    item.textContent = aviso
    return item
  }))
  get('script-notes-field').hidden = script.avisos.length === 0
  get('script-quotes').scrollTop = 0
  dialog.returnValue = ''
  dialog.showModal()
  return new Promise((resolve) => {
    dialog.addEventListener('close', () => {
      resolve(dialog.returnValue === 'create' ? script.citas.filter((_, index) => boxes[index].checked) : null)
    }, { once: true })
  })
}

async function pasteScript() {
  const html = await api.readScript()
  const fragments = html ? scriptFragments(html, new DOMParser()) : []
  const script = buildScript(fragments)
  if (!script.citas.length) {
    notice(missingScript, true)
    return
  }
  // Se pregunta después de leer el portapapeles para no pedir una confirmación inútil
  // cuando lo copiado no trae un guion.
  if (dirty && !window.confirm('Hay cambios sin guardar. ¿Quieres descartarlos y armar un episodio con el guion?')) return
  const quotes = await reviewScript(script)
  if (!quotes) return
  // Cada cita nace con la variante que propone la alternancia y el marcatexto; después se cambia a mano.
  const next = await api.create()
  next.cards = scriptEpisodeCards(next.cards[0], next.cards.at(-1)!, script.titulo, quotes)
  // La canción se conserva; las tarjetas nuevas nacen sin tramo.
  if (episode.song) {
    await api.copySong(episode.id, next.id, episode.song)
    next.song = { ...episode.song }
  }
  loadEditorEpisode(next)
  // No se guarda solo: el episodio queda pendiente para que Javier lo revise antes.
  changed()
  notice(`Episodio armado con ${quotes.length} ${quotes.length === 1 ? 'cita' : 'citas'}. Revísalo y pulsa Guardar episodio para conservarlo.`)
}

function move(offset: number) {
  const next = selected + offset
  if (next < 1 || next >= episode.cards.length - 1) return
  const cards = episode.cards
  ;[cards[selected], cards[next]] = [cards[next], cards[selected]]
  selected = next
  changed()
  renderEditor()
}

titleInput.addEventListener('input', () => {
  current().title = titleInput.value
  changed()
  listCards(false)
  renderPreview()
})
textInput.addEventListener('input', () => {
  const card = current()
  const text = textInput.value
  const range = card.highlight
  if (range && !text.startsWith(card.text.slice(0, range.end))) {
    if (text.endsWith(card.text.slice(range.start))) {
      const shift = text.length - card.text.length
      card.highlight = { start: range.start + shift, end: range.end + shift }
    } else {
      delete card.highlight
    }
    button('clear-highlight').hidden = !card.highlight
  }
  card.text = text
  changed()
  if (range && !card.highlight) notice('La frase marcada cambió. Selecciona nuevamente las palabras que quieras destacar.')
  listCards(false)
  renderPreview()
})
textInput.addEventListener('selectionchange', updateHighlightControl)
textInput.addEventListener('select', updateHighlightControl)
button('set-highlight').addEventListener('mousedown', (event) => {
  if (event.button === 0 && !button('set-highlight').disabled) event.preventDefault()
})
get('highlight-mode').addEventListener('change', () => {
  current().highlightMode = get<HTMLSelectElement>('highlight-mode').value as Card['highlightMode']
  changed()
  renderPreview()
})
button('set-highlight').addEventListener('click', () => {
  const selection = selectedQuoteText()
  const phrase = selection.trim()
  if (!phrase) {
    textInput.focus()
    notice('Selecciona las palabras de la cita que quieras marcar.')
    return
  }
  const start = textInput.selectionStart + selection.indexOf(phrase)
  const card = current()
  card.text = textInput.value
  card.highlight = { start, end: start + phrase.length }
  button('clear-highlight').hidden = false
  changed()
  renderPreview()
  notice('Frase marcada. En modo grabación podrás resaltarla cuando quieras.')
})
button('clear-highlight').addEventListener('click', () => {
  delete current().highlight
  button('clear-highlight').hidden = true
  changed()
  renderPreview()
  notice()
})
button('paste-text').addEventListener('click', () => {
  textInput.focus()
  void api.paste().catch(() => notice('No se pudo pegar el texto.', true))
})
function refreshCardOpacity() {
  changed()
  appearanceValues()
  for (const node of [previewCard, linkedView?.node]) {
    node?.style.setProperty('--card-alpha', String(Number(cardOpacity.value) / 100))
  }
  if (previewCard?.classList.contains('card--quote')) {
    const background = Number(cardOpacity.value) / 100
    previewCard.style.setProperty('--fondo-alpha', String(background))
    previewCard.style.setProperty('--letra-alpha', String(Number(textOpacity.value) / 100))
    previewCard.classList.toggle('con-halo', background < .4)
  }
}
textOpacity.addEventListener('input', () => {
  current().textOpacity = Number(textOpacity.value)
  if (current().textOpacity === 100) delete current().textOpacity
  refreshCardOpacity()
})
get('variant').addEventListener('change', () => {
  const card = current()
  card.variant = get<HTMLSelectElement>('variant').value as Card['variant']
  changed()
  appearanceValues()
  listCards()
  renderPreview()
})
cardOpacity.addEventListener('input', () => {
  current().opacity = Number(cardOpacity.value)
  refreshCardOpacity()
})
button('inherit-opacity').addEventListener('click', () => {
  delete current().opacity
  refreshCardOpacity()
})
for (const slider of [size, opacity]) slider.addEventListener('input', () => {
  episode.appearance = { ...episode.appearance, size: Number(size.value), opacity: Number(opacity.value) }
  changed()
  appearanceValues()
  renderPreview()
})

episodes.addEventListener('change', () => { void run(() => switchEpisode(episodes.value)) })
action('new', () => switchEpisode(''))
action('paste-script', pasteScript)
action('delete-episode', async () => {
  const next = await api.create()
  if (!await api.deleteEpisode(episode.id, dirty)) return
  loadEditorEpisode(next)
  await refreshEpisodes()
  notice('Episodio movido a la Papelera de Windows.')
})
async function saveEpisode() {
  await syncSongClips()
  await api.save(episode)
  setDirty(false)
  notice('Episodio guardado.')
  await refreshEpisodes()
}
action('save', saveEpisode)
// Al cerrar la ventana con cambios, «Guardar» guarda igual que el botón; si no se puede, la ventana no se cierra.
api.onSaveRequest((id) => {
  void (async () => {
    let saved = false
    if (audioLocked) notice('Termina o descarta la toma de audio antes de guardar.', true)
    else if (busy) notice('Espera a que termine lo que está en curso y vuelve a cerrar.', true)
    else await run(async () => { await saveEpisode(); saved = true })
    await api.saveDone(id, saved)
  })()
})
action('start', async () => {
  await syncSongClips()
  await api.start(episode)
  setDirty(false)
  notice()
  await refreshEpisodes()
})
action('stop', () => api.stop())
action('copy', async () => { await api.copyUrl(); notice('URL de OBS copiada.') })
for (const [id, command] of [['previous', 'previous'], ['next', 'next'], ['play', 'audio']] as [string, Action][]) {
  action(id, () => api.act(command))
}
action('toggle-visibility', () => api.act('visibility'))
action('toggle-highlight', () => api.act('highlight'))
function showPairing(info: RemotePairing | null) {
  pairing = info
  get('remote-pairing').hidden = !info
  get('remote-host').textContent = info?.address ?? ''
  get('remote-code').textContent = info?.code ?? ''
  button('remote-start').hidden = !!info
  get('remote-network').hidden = !!info || remoteAddress.options.length <= 1
}

remotePanel.addEventListener('toggle', () => {
  if (!remotePanel.open || pairing || !session?.active) return
  remoteAddress.replaceChildren()
  updateControls()
  void api.remoteAddresses().then((addresses) => {
    if (!remotePanel.open || !session?.active) return
    remoteAddress.replaceChildren(...addresses.map(({ address, name }) => new Option(`${name} · ${address}`, address)))
    get('remote-network').hidden = addresses.length <= 1
    get('remote-status').textContent = addresses.length ? '' : 'Conecta el PC a una red local para activar el control.'
    updateControls()
  }).catch(() => { get('remote-status').textContent = 'No se pudo consultar la red del PC.' })
})

action('remote-start', async () => {
  showPairing(await api.startRemote(remoteAddress.value))
})
action('remote-stop', async () => {
  await api.stopRemote()
  showPairing(null)
})
action('play-quote-audio', () => api.act('quote-audio'))
button('add').addEventListener('click', () => {
  selected = Math.min(selected + 1, episode.cards.length - 1)
  const kind = get<HTMLSelectElement>('add-kind').value as MiddleKind
  // Una cita añadida a mano nace Grafito; la alternancia solo la propone Pegar guion.
  episode.cards.splice(selected, 0, newMiddleCard(kind, crypto.randomUUID()))
  changed()
  renderEditor()
  ;(kind === 'quote' ? textInput : titleInput).focus()
})
button('up').addEventListener('click', () => move(-1))
button('down').addEventListener('click', () => move(1))
button('remove').addEventListener('click', () => {
  if (!window.confirm('¿Quitar esta tarjeta del episodio?')) return
  removedAudio.delete(current().id)
  removedRanges.delete(current().id)
  episode.cards.splice(selected, 1)
  changed()
  renderEditor()
  titleInput.focus()
})
action('import', async () => {
  const imported = await api.importAudio(episode.id)
  if (imported) assignAudio(imported)
})
action('import-image', async () => {
  const imported = await api.importImage(episode.id)
  if (!imported) return
  current().image = imported
  changed()
  renderEditor(false)
})
button('remove-image').addEventListener('click', () => {
  delete current().image
  changed()
  renderEditor(false)
  button('import-image').focus()
})
action('import-video', async () => {
  const imported = await api.importVideo(episode.id)
  if (!imported) return
  current().video = imported
  changed()
  renderEditor(false)
})
button('remove-video').addEventListener('click', () => {
  delete current().video
  delete current().videoLayout
  changed()
  renderEditor(false)
  button('import-video').focus()
})
button('restore-video-layout').addEventListener('click', () => {
  delete current().videoLayout
  changed()
  renderPreview()
})
// Elegir el ícono repite la entrada de la despedida en la vista previa, para ver cómo llega al final de la frase.
get<HTMLSelectElement>('farewell-icon').addEventListener('change', (event) => {
  current().farewellIcon = (event.target as HTMLSelectElement).value as FarewellIcon
  changed()
  clearCard(previewPrimary, false)
  renderPreview(true)
})
// Cambiar de composición conserva la frase, la firma, el ícono y la letra, quita la posición manual (que era para la
// otra composición) y repite la entrada para ver la despedida en su nuevo lugar.
get<HTMLSelectElement>('farewell-layout').addEventListener('change', (event) => {
  episode.cards[selected] = withFarewellLayout(current(), (event.target as HTMLSelectElement).value as FarewellLayout)
  changed()
  renderEditor(false)
  clearCard(previewPrimary, false)
  renderPreview(true)
})
get<HTMLSelectElement>('entrance-effect').addEventListener('change', (event) => {
  current().entranceEffect = (event.target as HTMLSelectElement).value as EntranceEffect
  delete current().coverEffect
  changed()
  clearCard(previewPrimary, false)
  renderPreview(true)
})
get('palette').addEventListener('change', () => {
  episode.appearance.palette = get<HTMLSelectElement>('palette').value as Episode['appearance']['palette']
  changed()
  renderPreview()
})
get('camera-opening').addEventListener('change', () => {
  episode.appearance.cameraOpening = get<HTMLInputElement>('camera-opening').checked
  changed()
})
get('frame').addEventListener('change', () => {
  if (get<HTMLInputElement>('frame').checked) episode.appearance.frame = 'vineta'
  else delete episode.appearance.frame
  changed()
  renderPreview()
})
get('photo-focus').addEventListener('change', () => {
  const focus = get<HTMLSelectElement>('photo-focus').value
  if (focus) current().photoFocus = focus as Card['photoFocus']
  else delete current().photoFocus
  changed()
  renderPreview(true)
})
button('preview-opening').addEventListener('click', () => {
  selected = 0
  renderEditor()
  clearCard(previewPrimary, false)
  renderPreview(true)
})
button('preview-entrance-effect').addEventListener('click', () => {
  clearCard(previewPrimary, false)
  renderPreview(true)
})
button('remove-audio').addEventListener('click', removeAssignedAudio)
button('undo-audio').addEventListener('click', () => {
  const range = removedRanges.get(current().id)
  if (range && episode.song) {
    current().songRange = range
    removedRanges.delete(current().id)
    changed()
    void run(async () => {
      await syncSongClips()
      renderEditor(false)
      notice('Tramo restaurado. Guarda el episodio para conservar el cambio.')
    })
    return
  }
  const previous = removedAudio.get(current().id)
  if (!previous) return
  assignAudio(previous)
  notice('Audio restaurado en la cita.')
  button('remove-audio').focus()
})
button('record-clip').addEventListener('click', () => { void audioEditor.record() })
button('adjust-song').addEventListener('click', () => openSongPanel(current().id))
button('open-song').addEventListener('click', () => openSongPanel())
action('choose-song', chooseSong)
button('trim-clip').addEventListener('click', () => {
  const asset = current().audio
  if (asset) void audioEditor.trim(() => api.readAudio(episode.id, asset), audioTypes[asset.extension])
})
button('backdrop').addEventListener('click', () => {
  const light = preview.classList.toggle('light')
  button('backdrop').setAttribute('aria-pressed', String(light))
  button('backdrop').textContent = light ? 'Fondo oscuro' : 'Fondo claro'
})
button('reset-layout').addEventListener('click', () => {
  delete current().layout
  changed()
  renderPreview()
  updateControls()
})
for (const [id, direction] of [['text-smaller', -1], ['text-larger', 1]] as const) {
  button(id).addEventListener('click', () => {
    const card = current()
    const next = (card.textSize ?? 100) + direction * textSizeRange.step
    if (next < textSizeRange.min || next > textSizeRange.max) return
    card.textSize = next
    previewCard?.style.setProperty('--text-scale', String(next / 100))
    changed()
    checkFit()
  })
}
// Los cambios sin guardar los pregunta el proceso principal al cerrar; aquí solo una toma de audio en curso.
window.addEventListener('beforeunload', (event) => { if (audioLocked) event.preventDefault() })
new ResizeObserver(checkFit).observe(preview)
void document.fonts.ready.then(checkFit)

try {
  episode = await api.create()
  api.onSession(renderSession)
  api.onLocalAudio((cue) => { void playLocalCue(cue) })
  renderEditor()
  renderSession(await api.session())
  await refreshEpisodes()
  const cleanup = await api.cleanupReport()
  if (cleanup) notice(cleanup.message, cleanup.error)
} catch (error) {
  notice(`No se pudo abrir Margen. ${(error as Error).message}`, true)
}
