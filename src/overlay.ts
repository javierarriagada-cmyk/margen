import { clearCard, setCardVisibility, setFrame, setFrameQuote, setQuoteHighlight, setSpeakerPlaying, showCard, updateCardProgress } from './card.js'
import type { CardView } from './card.js'
import { companionCard } from './model.js'
import type { AudioState, OverlayMessage, Playback, Stage } from './model.js'

type OverlayEvent = OverlayMessage | { type: 'connection'; token: string }

const frame = document.querySelector<HTMLElement>('.stage')!
const output = document.querySelector<HTMLElement>('#output')!
const primary = document.querySelector<HTMLElement>('#primary')!
const companion = document.querySelector<HTMLElement>('#companion')!
const source = new EventSource('/events')
let stage: Stage | null = null
let element: HTMLMediaElement | null = null
let view: CardView | null = null
let linkedView: CardView | null = null
let playingView: CardView | null = null
let playback: Playback | null = null
let token = ''
let command = 0
let visible = true
// Al conectarse (recargar la Fuente de navegador de OBS, cambiar de escena) la tarjeta aparece ya entrada.
let reconnecting = true

function report(state: AudioState) {
  if (playingView?.speaker) setSpeakerPlaying(playingView.speaker, state === 'playing', playback === 'video')
  if (!stage || !token || !command) return
  const params = new URLSearchParams({ revision: String(stage.revision), command: String(command), state })
  void fetch(`/audio-status?${params}`, { method: 'POST', headers: { 'X-Margen-Source': token } }).catch(() => {})
}

function clearAudio() {
  const old = element
  element = null
  if (playingView?.speaker) setSpeakerPlaying(playingView.speaker, false, playback === 'video')
  playingView = null
  playback = null
  if (!old) return
  old.pause()
  if (old instanceof HTMLVideoElement) return
  old.removeAttribute('src')
  old.load()
}

function bindSpeaker(cardView: CardView, target: Playback, revision: number) {
  cardView.speaker?.addEventListener('click', () => {
    if (token && visible && !stage?.hidden) void fetch(`/audio-toggle?revision=${revision}&playback=${target}`, {
      method: 'POST', headers: { 'X-Margen-Source': token },
    }).catch(() => {})
  })
}

function setCompanion(shown: boolean, animated = true) {
  if (!shown) {
    if (linkedView?.video === element) clearAudio()
    linkedView = null
    clearCard(companion, animated)
    return
  }
  if (!stage?.videoUrl || stage.card.kind !== 'quote' || linkedView) return
  linkedView = showCard(companion, companionCard(stage.card, stage.appearance), stage.appearance, { videoUrl: stage.videoUrl, animated })
  bindSpeaker(linkedView, 'video', stage.revision)
}

function setStage(next: Stage | null, animated = true) {
  clearAudio()
  const fadePrevious = !stage?.hidden
  if (!fadePrevious) clearCard(primary, false)
  setCompanion(false, fadePrevious)
  stage = next
  command = 0
  if (next) {
    setCardVisibility(output, !next.hidden, false)
    view = showCard(primary, next.card, next.appearance, {
      imageUrl: next.imageUrl, videoUrl: next.videoUrl, highlighted: next.highlighted, animated,
    })
    bindSpeaker(view, view.video ? 'video' : 'audio', next.revision)
    if (next.companionVisible) setCompanion(true, animated)
  } else {
    clearCard(primary)
    view = null
  }
  // El marco del episodio queda debajo de la tarjeta y no se va con ↑; sin sesión no hay marco.
  setFrame(frame, next?.appearance ?? null, animated)
  setFrameQuote(frame, next?.card.kind === 'quote' && !next.hidden)
}

function trackPlayback(media: HTMLMediaElement) {
  media.loop = false
  media.addEventListener('ended', () => { if (media === element) report('ended') })
  media.addEventListener('error', () => { if (media === element) report('error') })
  media.addEventListener('timeupdate', () => { if (media === element && playingView) updateCardProgress(playingView, media) })
}

async function cue(event: Extract<OverlayMessage, { type: 'cue' }>) {
  if (!stage || (!stage.audioUrl && !stage.videoUrl) || stage.revision !== event.revision) return
  command = event.command
  const target = event.playback ?? (stage.videoUrl ? 'video' : 'audio')
  if (event.cue === 'pause') {
    element?.pause()
    report('paused')
    return
  }
  if (!visible) {
    report('error')
    return
  }
  if (playback !== target || !element || (element.error && target === 'audio')) {
    clearAudio()
    playingView = target === 'video' && stage.card.kind === 'quote' ? linkedView : view
    playback = target
    element = target === 'video' ? playingView?.video ?? null : stage.audioUrl ? new Audio(stage.audioUrl) : null
    if (!element) { report('error'); return }
    trackPlayback(element)
  }
  if (!element) return
  if (element.error) element.load()
  const audio = element
  try {
    if (audio.ended) audio.currentTime = 0
    await audio.play()
    if (audio === element && event.command === command) report('playing')
  } catch {
    if (audio === element && event.command === command) report('error')
  }
}

source.onmessage = (message) => {
  const event = JSON.parse(message.data) as OverlayEvent
  if (event.type === 'connection') {
    token = event.token
    reconnecting = true
  }
  if (event.type === 'stage') {
    setStage(event.stage, !reconnecting)
    reconnecting = false
  }
  if (event.type === 'visibility' && stage?.revision === event.revision) {
    stage.hidden = event.hidden
    setCardVisibility(output, !event.hidden)
    setFrameQuote(frame, stage.card.kind === 'quote' && !event.hidden)
  }
  if (event.type === 'companion' && stage?.revision === event.revision) {
    stage.companionVisible = event.shown
    setCompanion(event.shown)
  }
  if (event.type === 'highlight' && stage?.revision === event.revision && view) {
    stage.highlighted = event.shown
    setQuoteHighlight(view, event.shown)
  }
  if (event.type === 'cue') void cue(event)
}

source.onerror = () => {
  token = ''
  setStage(null)
}

window.addEventListener('obsSourceVisibleChanged', (event) => {
  visible = (event as CustomEvent<{ visible: boolean }>).detail.visible
  if (!visible && element && !element.ended) {
    element.pause()
    report('paused')
  }
})
