import { encodeClip } from './wav.js'

type AudioMode = 'idle' | 'opening' | 'recording' | 'loading' | 'review' | 'saving'
const seconds = new Intl.NumberFormat('es-CL', { minimumFractionDigits: 1, maximumFractionDigits: 1, useGrouping: false })

export function parseSeconds(value: string) {
  const text = value.trim()
  return /^(?:\d+(?:[,.]\d)?|[,.]\d)$/.test(text) ? Number(text.replace(',', '.')) : NaN
}

export function setupAudioEditor({ lock, use, remove }: {
  lock: (locked: boolean) => void; use: (bytes: ArrayBuffer) => Promise<void>; remove: () => void;
}) {
  const get = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
  const panel = get('audio-tools')
  const status = get('audio-status')
  const review = get('audio-review')
  const player = get<HTMLAudioElement>('audio-source')
  const from = get<HTMLInputElement>('audio-from')
  const to = get<HTMLInputElement>('audio-to')
  const stop = get<HTMLButtonElement>('audio-stop')
  const cancel = get<HTMLButtonElement>('audio-cancel')
  const removeButton = get<HTMLButtonElement>('audio-remove-assigned')
  const listen = get<HTMLButtonElement>('audio-listen')
  const keep = get<HTMLButtonElement>('audio-keep')

  let mode: AudioMode = 'idle'
  let recorder: MediaRecorder | null = null
  let stream: MediaStream | null = null
  let discard = false
  let editingAssigned = false
  let decoded: AudioBuffer | null = null
  let sourceUrl: string | null = null
  let sample: HTMLAudioElement | null = null
  let sampleUrl: string | null = null

  function range(): [number, number] | null {
    if (!decoded) return null
    const start = parseSeconds(from.value)
    const requestedEnd = parseSeconds(to.value)
    if (requestedEnd > Math.ceil(decoded.duration * 10) / 10) return null
    const end = Math.min(requestedEnd, decoded.duration)
    return Number.isFinite(start) && Number.isFinite(end) && start >= 0 && end - start >= 0.01 ? [start, end] : null
  }

  function render(message: string) {
    status.textContent = message
    panel.hidden = mode === 'idle' && !message
    review.hidden = mode !== 'review' && mode !== 'saving'
    stop.hidden = mode !== 'recording'
    cancel.hidden = mode !== 'recording' && mode !== 'review'
    cancel.textContent = mode === 'recording' ? 'Cancelar grabación' : editingAssigned ? 'Cancelar recorte' : 'Descartar toma'
    removeButton.hidden = mode !== 'review' || !editingAssigned
    from.disabled = to.disabled = mode !== 'review'
    listen.disabled = keep.disabled = mode !== 'review' || !range()
    if (mode !== 'review') player.pause()
  }

  function step(next: AudioMode, message = '') {
    mode = next
    lock(next !== 'idle')
    render(message)
  }

  function stopSample() {
    const old = sample
    sample = null
    old?.pause()
    if (sampleUrl) URL.revokeObjectURL(sampleUrl)
    sampleUrl = null
    listen.textContent = 'Escuchar recorte'
  }

  function releaseMic() {
    stream?.getTracks().forEach((track) => track.stop())
    stream = null
  }

  function reset(message = '') {
    releaseMic()
    stopSample()
    player.pause()
    player.removeAttribute('src')
    player.load()
    if (sourceUrl) URL.revokeObjectURL(sourceUrl)
    sourceUrl = null
    decoded = null
    editingAssigned = false
    step('idle', message)
  }

  async function ready(bytes: ArrayBuffer, original?: Blob) {
    const decoder = new OfflineAudioContext(1, 1, 48000)
    decoded = await decoder.decodeAudioData(bytes)
    if (decoded.duration < 0.01) throw new Error('El audio está vacío.')
    from.value = '0,0'
    to.value = seconds.format(Math.ceil(decoded.duration * 10) / 10)
    const audio = original ?? new Blob([encodeClip(decoded, 0, decoded.duration)], { type: 'audio/wav' })
    sourceUrl = URL.createObjectURL(audio)
    player.src = sourceUrl
    step('review', 'Escribe el inicio y el final en segundos, con un decimal.')
    from.focus()
  }

  async function record() {
    if (mode !== 'idle') return
    step('opening', 'Abriendo el micrófono…')
    let started: MediaRecorder
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false })
      started = new MediaRecorder(stream, { mimeType: 'audio/webm;codecs=opus' })
    } catch (error) {
      const reason = (error as Error).name
      reset(reason === 'NotAllowedError' ? 'Windows no permitió el acceso al micrófono. Revisa los permisos de micrófono.' :
        reason === 'NotFoundError' ? 'Conecta un micrófono y vuelve a intentarlo.' : 'No se pudo iniciar el micrófono.')
      return
    }

    const chunks: Blob[] = []
    let failed = false
    discard = false
    recorder = started
    started.ondataavailable = ({ data }) => { if (data.size) chunks.push(data) }
    started.onerror = () => { failed = true }
    started.onstop = async () => {
      releaseMic()
      recorder = null
      if (discard) { reset(); return }
      if (failed) { reset('La grabación se interrumpió. Inténtalo de nuevo.'); return }
      step('loading', 'Preparando la toma…')
      try {
        await ready(await new Blob(chunks, { type: started.mimeType }).arrayBuffer())
      } catch {
        reset('No se pudo preparar la toma. Graba unos segundos e inténtalo de nuevo.')
      }
    }
    try {
      started.start(1000)
      step('recording', 'Grabando desde el micrófono…')
      stop.focus()
    } catch {
      recorder = null
      reset('No se pudo iniciar la grabación.')
    }
  }

  function endRecording(cancelled: boolean) {
    if (recorder?.state !== 'recording') return
    discard = cancelled
    step('loading', cancelled ? 'Cancelando la toma…' : 'Preparando la toma…')
    recorder.stop()
    releaseMic()
  }

  function refreshRange() {
    stopSample()
    const selection = range()
    render(selection ? `Se aplicará el tramo de ${seconds.format(selection[0])} a ${seconds.format(parseSeconds(to.value))} s.` :
      'Usa hasta un decimal. El final debe quedar después del inicio y dentro de la duración del audio.')
  }

  async function preview() {
    if (sample) { stopSample(); return }
    const selection = range()
    if (!decoded || !selection || mode !== 'review') return
    player.pause()
    try {
      sampleUrl = URL.createObjectURL(new Blob([encodeClip(decoded, ...selection)], { type: 'audio/wav' }))
      const clip = new Audio(sampleUrl)
      sample = clip
      clip.onended = () => { if (sample === clip) stopSample() }
      listen.textContent = 'Detener recorte'
      await clip.play()
    } catch {
      stopSample()
      render('No se pudo reproducir el recorte.')
    }
  }

  async function save() {
    const selection = range()
    if (!decoded || !selection || mode !== 'review') return
    stopSample()
    const source = decoded
    step('saving', 'Guardando el extracto…')
    try {
      await use(encodeClip(source, ...selection))
      reset()
      get('record-clip').focus()
    } catch (error) {
      step('review', (error as Error).message.replace(/^Error invoking remote method '.*?': Error: /, ''))
    }
  }

  player.addEventListener('play', stopSample)
  stop.addEventListener('click', () => endRecording(false))
  cancel.addEventListener('click', () => {
    if (mode === 'recording') endRecording(true)
    else if (mode === 'review') {
      const origin = editingAssigned ? 'trim-clip' : 'record-clip'
      reset()
      get(origin).focus()
    }
  })
  removeButton.addEventListener('click', () => {
    if (mode !== 'review' || !editingAssigned) return
    reset()
    remove()
  })
  for (const input of [from, to]) input.addEventListener('input', refreshRange)
  listen.addEventListener('click', () => { void preview() })
  keep.addEventListener('click', () => { void save() })

  return {
    record,
    clearMessage() { if (mode === 'idle') render('') },
    async trim(load: () => Promise<Uint8Array>, mime: string) {
      if (mode !== 'idle') return
      editingAssigned = true
      step('loading', 'Abriendo el audio…')
      try {
        const input = await load()
        const bytes = new ArrayBuffer(input.byteLength)
        new Uint8Array(bytes).set(input)
        await ready(bytes, new Blob([bytes], { type: mime }))
      } catch (error) {
        const failure = (error as Error).message.replace(/^Error invoking remote method '.*?': Error: /, '')
        reset(failure.includes('demasiado grande') ? failure : 'No se pudo abrir este audio para recortarlo.')
      }
    },
  }
}
