import type { Action, AudioState, Cue, Episode, OverlayMessage, Playback, SessionInfo, Stage } from './model.js'

export class Recording {
  private episode: Episode | null = null
  private index = 0
  private revision = 0
  private hidden = false
  private opening = false
  private command = 0
  private audio: AudioState = 'idle'
  private playback: Playback | null = null
  private companionVisible = false
  private highlighted = false
  connection = false
  conflicts: string[] = []
  url: string | null = null
  serverError: string | null = null

  constructor(private publish: (message: OverlayMessage) => void, private changed: () => void) {}

  get stage(): Stage | null {
    if (!this.episode) return null
    const card = this.episode.cards[this.index]
    return {
      card, appearance: this.episode.appearance, revision: this.revision, hidden: this.hidden, companionVisible: this.companionVisible,
      audioUrl: card.audio ? `/audio/${card.audio.id}` : null,
      imageUrl: card.image ? `/image/${card.image.id}` : null,
      videoUrl: card.video ? `/video/${card.video.id}` : null,
      highlighted: this.highlighted,
    }
  }

  get info(): SessionInfo {
    return {
      active: this.episode !== null, url: this.url, serverError: this.serverError, connected: this.connection,
      index: this.index, total: this.episode?.cards.length ?? 0, stage: this.stage,
      audio: this.audio, playback: this.playback, conflicts: this.conflicts,
    }
  }

  get asset() {
    if (!this.episode) return null
    const asset = this.episode.cards[this.index].audio
    return asset ? { id: this.episode.id, asset } : null
  }

  get video() {
    if (!this.episode) return null
    const asset = this.episode.cards[this.index].video
    return asset ? { id: this.episode.id, asset } : null
  }

  get image() {
    if (!this.episode) return null
    const asset = this.episode.cards[this.index].image
    return asset ? { id: this.episode.id, asset } : null
  }

  start(episode: Episode) {
    this.episode = episode
    this.index = 0
    this.updateStage(!!episode.appearance.cameraOpening)
  }

  stop() {
    this.episode = null
    this.index = 0
    this.conflicts = []
    this.updateStage()
  }

  private updateStage(opening = false) {
    this.revision++
    this.audio = 'idle'
    this.playback = null
    this.companionVisible = false
    this.highlighted = false
    this.opening = opening
    this.hidden = opening
    this.publish({ type: 'stage', stage: this.stage })
    this.changed()
  }

  connect(connected: boolean) {
    if (this.connection === connected) return
    this.connection = connected
    this.command++
    this.audio = 'idle'
    this.playback = null
    this.showCompanion(false)
    this.changed()
  }

  act(action: Action) {
    if (!this.episode) return
    if (this.opening && (action === 'next' || action === 'visibility')) {
      this.updateStage()
      return
    }
    if (action === 'highlight') {
      if (this.hidden || !this.episode.cards[this.index].highlight) return
      this.highlighted = !this.highlighted
      this.publish({ type: 'highlight', revision: this.revision, shown: this.highlighted })
      this.changed()
      return
    }
    const playing = this.audio === 'playing' || this.audio === 'loading'
    if (action === 'visibility') {
      this.hidden = !this.hidden
      if (this.hidden && playing && this.playback) this.sendCue('pause', this.playback)
      this.publish({ type: 'visibility', revision: this.revision, hidden: this.hidden })
      this.changed()
      return
    }
    if (action === 'audio' || action === 'quote-audio') {
      const playback = action === 'audio' && this.video ? 'video' : 'audio'
      if (this.hidden || (playback === 'audio' && !this.asset)) return
      const cue = playing && this.playback === playback ? 'pause' : 'play'
      this.showCompanion(playback === 'video' && this.stage?.card.kind === 'quote')
      this.sendCue(cue, playback)
      this.changed()
      return
    }
    const next = this.index + (action === 'next' ? 1 : -1)
    if (next < 0 || next >= this.episode.cards.length) return
    this.index = next
    this.updateStage()
  }

  private sendCue(cue: Cue, playback: Playback) {
    this.audio = cue === 'pause' ? 'paused' : 'loading'
    this.playback = playback
    this.publish({ type: 'cue', revision: this.revision, command: ++this.command, cue, playback })
  }

  private showCompanion(shown: boolean) {
    if (this.companionVisible === shown) return
    this.companionVisible = shown
    this.publish({ type: 'companion', revision: this.revision, shown })
  }

  report(revision: number, command: number, audio: AudioState, fromLocal = false) {
    if (fromLocal === this.connection || (!this.asset && !this.video) || revision !== this.revision || command !== this.command) return
    if ((this.audio === 'ended' || this.audio === 'error') && audio === 'playing') return
    this.audio = audio
    if (this.playback === 'video' && (audio === 'ended' || audio === 'error')) this.showCompanion(false)
    this.changed()
  }
}
