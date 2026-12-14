import assert from 'node:assert/strict'
import { setTimeout as delay } from 'node:timers/promises'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'
import { Recording } from '../dist/session.js'
import { OverlayServer } from '../dist/server.js'
import { EpisodeStore, newEpisode } from '../dist/store.js'

test('camera opening reveals the cover on the first remote advance and navigates on the next', () => {
  const episode = newEpisode()
  episode.appearance.cameraOpening = true
  const recording = new Recording(() => {}, () => {})
  recording.start(episode)
  const first = recording.stage.revision
  assert.equal(recording.stage.hidden, true)
  recording.act('next')
  assert.equal(recording.stage.card.kind, 'cover')
  assert.equal(recording.stage.hidden, false)
  assert.ok(recording.stage.revision > first)
  recording.act('next')
  assert.equal(recording.stage.card.kind, 'farewell')
  recording.act('previous')
  assert.equal(recording.stage.hidden, false)
})

test('local quote plays once, can be replayed, and reconnects silently', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'margen-'))
  const store = new EpisodeStore(join(root, 'episodes'))
  const received = []
  const recording = new Recording((message) => { received.push(message); server.broadcast(message) }, () => {})
  const server = new OverlayServer(fileURLToPath(new URL('../dist', import.meta.url)), recording, store)
  const url = await server.listen(0)
  const aborts = []
  t.after(async () => {
    aborts.forEach((controller) => controller.abort())
    server.close()
    await rm(root, { recursive: true, force: true })
  })

  async function connect() {
    const abort = new AbortController()
    aborts.push(abort)
    const response = await fetch(`${url}events`, { signal: abort.signal })
    const reader = response.body.getReader()
    const decoder = new TextDecoder()
    let buffer = ''
    return {
      abort,
      async next() {
        while (!buffer.includes('\n\n')) {
          const { done, value } = await reader.read()
          assert.equal(done, false)
          buffer += decoder.decode(value, { stream: true })
        }
        const boundary = buffer.indexOf('\n\n')
        const event = JSON.parse(buffer.slice(6, boundary))
        buffer = buffer.slice(boundary + 2)
        return event
      },
    }
  }

  const episode = newEpisode()
  const original = join(root, 'extracto.wav')
  await writeFile(original, 'abcdef')
  const audio = await store.importAudio(episode.id, original)
  const quote = { id: crypto.randomUUID(), kind: 'quote', title: 'Fuente', text: 'El extracto', audio, highlight: { start: 3, end: 11 } }
  const imageFile = join(root, 'imagen.png')
  const imageBytes = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jB9sAAAAASUVORK5CYII=', 'base64')
  await writeFile(imageFile, imageBytes)
  const image = await store.importImage(episode.id, imageFile)
  const picture = { id: crypto.randomUUID(), kind: 'image', title: 'Imagen', text: '', image }
  episode.cards[0].title = 'Un episodio'
  episode.cards[0].coverEffect = 'reveal'
  episode.cards.splice(1, 0, quote, picture)
  await store.save(episode)
  await rm(original)
  await rm(imageFile)
  assert.deepEqual(await store.load(episode.id), episode)
  assert.equal(await readFile(store.audioPath(episode.id, audio), 'utf8'), 'abcdef')

  let source = await connect()
  const { token } = await source.next()
  assert.deepEqual(await source.next(), { type: 'stage', stage: null })
  recording.start(episode)
  assert.equal((await source.next()).stage.card.kind, 'cover')
  recording.act('next')
  const { stage } = await source.next()
  assert.equal(stage.card.id, quote.id)
  assert.equal(stage.highlighted, false)
  const range = await fetch(new URL(stage.audioUrl, url), { headers: { Range: 'bytes=1-3' } })
  assert.equal(range.status, 206)
  assert.equal(await range.text(), 'bcd')

  const clickSpeaker = (revision, key = token) => fetch(`${url}audio-toggle?revision=${revision}`, {
    method: 'POST', headers: { 'X-Margen-Source': key, Origin: new URL(url).origin },
  })
  assert.equal((await clickSpeaker(stage.revision, 'wrong-token')).status, 403)
  assert.equal((await clickSpeaker(stage.revision - 1)).status, 204)
  assert.equal(recording.info.audio, 'idle')
  assert.equal((await clickSpeaker(stage.revision)).status, 204)
  const first = await source.next()
  assert.equal(first.cue, 'play')
  recording.act('highlight')
  assert.deepEqual(await source.next(), { type: 'highlight', revision: stage.revision, shown: true })
  assert.equal(recording.info.audio, 'loading')
  const report = await fetch(`${url}audio-status?revision=${stage.revision}&command=${first.command}&state=ended`, {
    method: 'POST', headers: { 'X-Margen-Source': token, Origin: new URL(url).origin },
  })
  assert.equal(report.status, 204)
  assert.equal(recording.info.audio, 'ended')
  recording.report(stage.revision, first.command, 'playing')
  assert.equal(recording.info.audio, 'ended')
  assert.equal(recording.stage.card.id, quote.id)
  assert.equal(received.filter(({ type }) => type === 'cue').length, 1)
  recording.act('audio')
  const replay = await source.next()
  assert.equal(replay.cue, 'play')
  assert.notEqual(replay.command, first.command)
  source.abort.abort()
  for (let attempt = 0; recording.info.connected && attempt < 50; attempt++) await delay(20)
  assert.equal(recording.info.connected, false)
  assert.equal(recording.info.audio, 'idle')
  recording.act('audio')
  const local = received.at(-1)
  assert.equal(local.cue, 'play')
  recording.report(stage.revision, local.command, 'playing')
  assert.equal(recording.info.audio, 'loading')
  recording.report(stage.revision, local.command, 'playing', true)
  assert.equal(recording.info.audio, 'playing')
  source = await connect()
  assert.equal((await source.next()).type, 'connection')
  const restored = (await source.next()).stage
  assert.equal(restored.card.id, quote.id)
  assert.equal(restored.highlighted, true)
  assert.equal(recording.info.audio, 'idle')
  recording.report(stage.revision, local.command, 'playing', true)
  assert.equal(recording.info.audio, 'idle')
  assert.equal(received.filter(({ type }) => type === 'cue').length, 3)
  assert.equal((await fetch(`${url}image/${image.id}`)).status, 404)
  recording.act('next')
  const imageStage = (await source.next()).stage
  assert.equal(imageStage.card.id, picture.id)
  const imageResponse = await fetch(new URL(imageStage.imageUrl, url))
  assert.equal(imageResponse.headers.get('content-type'), 'image/png')
  assert.deepEqual(Buffer.from(await imageResponse.arrayBuffer()), imageBytes)
  recording.act('next')
  assert.equal((await source.next()).stage.card.kind, 'farewell')
  assert.equal((await fetch(new URL(imageStage.imageUrl, url))).status, 404)
  recording.report(stage.revision, replay.command, 'playing')
  assert.equal(recording.info.audio, 'idle')
  recording.act('previous')
  await source.next()
  recording.act('previous')
  assert.equal((await source.next()).stage.highlighted, false)
  recording.stop()
  assert.deepEqual(await source.next(), { type: 'stage', stage: null })
})

test('camera-only view preserves the active card and pauses playback without restarting it', () => {
  const messages = []
  const recording = new Recording((message) => messages.push(message), () => {})
  const episode = newEpisode()
  const id = crypto.randomUUID()
  episode.cards.splice(1, 0, {
    id, kind: 'quote', text: 'Cita', title: '',
    audio: { id: crypto.randomUUID(), name: 'extracto.wav', extension: 'wav' },
  })
  recording.start(episode)
  recording.act('next')
  recording.act('audio')
  const play = messages.at(-1)
  recording.report(play.revision, play.command, 'playing', true)
  recording.act('visibility')
  assert.equal(messages.at(-2).cue, 'pause')
  assert.deepEqual(messages.at(-1), { type: 'visibility', revision: play.revision, hidden: true })
  assert.equal(recording.stage.card.id, id)
  assert.equal(recording.stage.hidden, true)
  assert.equal(recording.info.audio, 'paused')
  const count = messages.length
  recording.act('audio')
  assert.equal(messages.length, count)
  recording.act('visibility')
  assert.deepEqual(messages.at(-1), { type: 'visibility', revision: play.revision, hidden: false })
  assert.equal(recording.info.audio, 'paused')
  assert.equal(messages.length, count + 1)
  recording.act('visibility')
  recording.act('next')
  assert.equal(recording.stage.card.kind, 'farewell')
  assert.equal(recording.stage.hidden, false)
})

test('a companion video leaves its quote visible and plays independently of the quote audio', () => {
  const messages = []
  const recording = new Recording((message) => messages.push(message), () => {})
  const episode = newEpisode()
  const id = crypto.randomUUID()
  episode.cards.splice(1, 0, {
    id, kind: 'quote', text: 'Cita', title: '',
    audio: { id: crypto.randomUUID(), name: 'extracto.wav', extension: 'wav' },
    video: { id: crypto.randomUUID(), name: 'extracto.webm', extension: 'webm' },
  })
  recording.start(episode)
  recording.act('next')
  const { revision } = recording.stage
  assert.equal(recording.stage.companionVisible, false)
  recording.act('audio')
  const play = messages.at(-1)
  assert.deepEqual(messages.at(-2), { type: 'companion', revision, shown: true })
  assert.equal(play.playback, 'video')
  recording.report(revision, play.command, 'ended', true)
  assert.deepEqual(messages.at(-1), { type: 'companion', revision, shown: false })
  assert.equal(recording.stage.card.id, id)
  recording.act('quote-audio')
  const separate = messages.at(-1)
  assert.equal(separate.playback, 'audio')
  assert.equal(recording.stage.companionVisible, false)
  recording.act('audio')
  assert.equal(messages.at(-1).playback, 'video')
  recording.report(revision, separate.command, 'ended', true)
  assert.equal(recording.stage.companionVisible, true)
  recording.act('visibility')
  assert.equal(messages.at(-2).playback, 'video')
  assert.equal(messages.at(-2).cue, 'pause')
  assert.equal(recording.stage.companionVisible, true)
})
