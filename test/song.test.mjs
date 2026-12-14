import assert from 'node:assert/strict'
import { mkdtemp, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { EpisodeStore, newEpisode, validate } from '../dist/store.js'
import { Recording } from '../dist/session.js'
import { compensate, computePeaks, decodePeaks, encodePeaks, nextUnmarked, pressMark, songEnd } from '../dist/song.js'
import { encodeClip } from '../dist/wav.js'

const rate = 1000
const constant = (seconds, value = 0.5, channels = 1) => {
  const data = Array.from({ length: channels }, () => new Float32Array(seconds * rate).fill(value))
  return { length: seconds * rate, numberOfChannels: channels, sampleRate: rate, getChannelData: (channel) => data[channel] }
}
const samples = (wave) => {
  const view = new DataView(wave)
  const count = view.getUint32(40, true) / 2
  return Array.from({ length: count }, (_, index) => view.getInt16(44 + index * 2, true))
}

test('a song range WAV keeps exactly the range samples with a 60 ms fade in and an 800 ms fade out', () => {
  const source = constant(10)
  const faded = samples(encodeClip(source, 2, 7, true))
  const plain = samples(encodeClip(source, 2, 7))
  assert.equal(faded.length, 5000)
  assert.equal(faded[0], 0)
  assert.equal(faded.at(-1), 0)
  assert.equal(faded[30], Math.trunc(0.5 * 0.5 * 32767))
  assert.equal(faded[60], plain[60])
  assert.equal(faded[4999 - 400], Math.trunc(0.5 * 0.5 * 32767))
  // Entre los fundidos, las muestras quedan intactas.
  assert.deepEqual(faded.slice(60, 4999 - 800), plain.slice(60, 4999 - 800))
})

test('a range shorter than 3 s fades out over a quarter of its length', () => {
  const faded = samples(encodeClip(constant(10), 1, 3, true))
  assert.equal(faded.length, 2000)
  assert.equal(faded.at(-1), 0)
  assert.equal(faded[1999 - 250], Math.trunc(0.5 * 0.5 * 32767))
  assert.equal(faded[1999 - 500], Math.trunc(0.5 * 32767))
  assert.equal(faded[1999 - 499] < faded[1999 - 500], true)
})

test('own audio keeps the old trim without fades', () => {
  const plain = samples(encodeClip(constant(2), 0, 1))
  assert.equal(plain[0], Math.trunc(0.5 * 32767))
  assert.equal(plain.at(-1), Math.trunc(0.5 * 32767))
})

test('the start mark is moved 0.3 s earlier, never below zero', () => {
  assert.equal(compensate(0.2), 0)
  assert.equal(compensate(10), 9.7)
  assert.equal(compensate(10.04), 9.7)
})

test('the M key alternates start and end and moves to the next card without a range, starting with the cover', () => {
  const cards = [
    { id: 'cover', kind: 'cover', title: 'Portada', text: '' },
    { id: 'q1', kind: 'quote', title: '', text: 'Primera' },
    { id: 'concept', kind: 'concept', title: 'Un concepto', text: '' },
    { id: 'q2', kind: 'quote', title: '', text: 'Segunda', songRange: { start: 40, end: 50 } },
    { id: 'q3', kind: 'quote', title: '', text: 'Tercera' },
    { id: 'bye', kind: 'farewell', title: 'Gracias', text: '' },
  ]
  const state = { target: nextUnmarked(cards) }
  assert.equal(state.target, 'cover')
  assert.equal(pressMark(state, cards, 5, 120), 'start')
  assert.equal(state.pending, 4.7)
  assert.equal(cards[0].songRange, undefined)
  assert.equal(pressMark(state, cards, 8.04, 120), 'end')
  assert.deepEqual(cards[0].songRange, { start: 4.7, end: 8 })
  assert.equal(state.target, 'q1')
  pressMark(state, cards, 10, 120)
  pressMark(state, cards, 20, 120)
  assert.deepEqual(cards[1].songRange, { start: 9.7, end: 20 })
  // Salta la cita que ya tiene tramo y el concepto, que no se marca.
  assert.equal(state.target, 'q3')
  pressMark(state, cards, 60, 120)
  pressMark(state, cards, 70, 120)
  assert.deepEqual(cards[4].songRange, { start: 59.7, end: 70 })
  assert.equal(state.target, undefined)
  // Elegir una tarjeta en la lista rehace su tramo.
  state.target = 'q2'
  pressMark(state, cards, 41, 120)
  pressMark(state, cards, 45, 120)
  assert.deepEqual(cards[3].songRange, { start: 40.7, end: 45 })
  assert.equal(nextUnmarked([{ id: 'a', kind: 'cover', title: '', text: '' }, { id: 'b', kind: 'quote', title: '', text: '' }], 'b'), 'a')
})

test('an end mark before the start changes nothing', () => {
  const cards = [{ id: 'cover', kind: 'cover', title: '', text: '' }, { id: 'bye', kind: 'farewell', title: '', text: '' }]
  const state = { target: 'cover' }
  pressMark(state, cards, 0.1, 30)
  assert.equal(pressMark(state, cards, 0, 30), 'ignored')
  assert.equal(cards[0].songRange, undefined)
})

test('peaks are a few thousand values per minute and survive the file format', () => {
  const peaks = computePeaks([new Float32Array(60 * 48000).fill(0.25)], 48000)
  assert.equal(peaks.length, 3000)
  assert.equal(peaks[0], Math.round(0.25 * 255))
  const decoded = decodePeaks(encodePeaks(peaks, 50, 60))
  assert.equal(decoded.perSecond, 50)
  assert.equal(decoded.duration, 60)
  assert.deepEqual(decoded.peaks, peaks)
  assert.throws(() => decodePeaks(new ArrayBuffer(8)))
})

function songEpisode() {
  const episode = newEpisode()
  episode.song = { asset: { id: crypto.randomUUID(), name: 'Canción.mp3', extension: 'mp3' }, peaks: `${crypto.randomUUID()}.peaks`, duration: 600.04 }
  episode.cards.splice(1, 0, {
    id: crypto.randomUUID(), kind: 'quote', title: '', text: 'Una cita', songRange: { start: 12.3, end: 20 },
    audio: { id: crypto.randomUUID(), name: 'Tramo de la canción.wav', extension: 'wav' },
  })
  return episode
}

test('an episode saved before songs still validates and opens', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'margen-song-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const store = new EpisodeStore(root)
  const episode = newEpisode()
  episode.cards[0].title = 'Antes del encargo 5'
  await store.save(episode)
  assert.deepEqual(await store.load(episode.id), episode)
  assert.doesNotThrow(() => validate(songEpisode()))
})

test('validation rejects ranges that end before they start, negatives and ranges past the song', () => {
  const broken = (change) => { const episode = songEpisode(); change(episode, episode.cards[1]); return () => validate(episode) }
  assert.throws(broken((_, card) => { card.songRange = { start: 20, end: 20 } }), /tramo/)
  assert.throws(broken((_, card) => { card.songRange = { start: 20, end: 12.3 } }), /tramo/)
  assert.throws(broken((_, card) => { card.songRange = { start: -0.1, end: 2 } }), /tramo/)
  assert.throws(broken((_, card) => { card.songRange = { start: 500, end: 600.2 } }), /tramo/)
  assert.throws(broken((_, card) => { card.songRange = { start: 1.25, end: 2 } }), /tramo/)
  assert.doesNotThrow(broken((_, card) => { card.songRange = { start: 500, end: songEnd(600.04) } }))
  assert.throws(broken((episode) => { delete episode.song }), /canción/)
  assert.throws(broken((_, card) => { delete card.audio }), /audio/)
  assert.throws(broken((episode) => { episode.song.duration = -1 }), /canción/)
  assert.throws(broken((episode) => { episode.cards[0].audio = { id: crypto.randomUUID(), name: 'propio.mp3', extension: 'mp3' } }), /audio/)
  assert.doesNotThrow(broken((episode) => {
    episode.cards[0].songRange = { start: 0, end: 4.5 }
    episode.cards[0].audio = { id: crypto.randomUUID(), name: 'Tramo de la canción.wav', extension: 'wav' }
  }))
  assert.throws(broken((episode) => {
    episode.cards.splice(1, 0, { id: crypto.randomUUID(), kind: 'concept', title: 'Idea', text: '', songRange: { start: 1, end: 2 } })
  }), /tramo/)
})

test('saving keeps range WAVs in step with their range and leaves no orphans behind', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'margen-song-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const store = new EpisodeStore(root)
  const episode = newEpisode()
  const file = join(root, 'cancion.mp3')
  await writeFile(file, 'no es audio de verdad')
  const asset = await store.importSong(episode.id, file)
  const peaks = await store.saveSongPeaks(episode.id, asset, encodePeaks(new Uint8Array(500), 50, 10))
  episode.song = { asset, peaks, duration: 10 }
  const quote = { id: crypto.randomUUID(), kind: 'quote', title: '', text: 'Cita', songRange: { start: 1, end: 3 } }
  episode.cards.splice(1, 0, quote)
  const clip = (range) => encodeClip(constant(10), range.start, range.end, true)
  quote.audio = await store.saveSongClip(episode.id, quote.songRange, clip(quote.songRange))
  const stale = await store.saveSongClip(episode.id, { start: 1, end: 2 }, clip({ start: 1, end: 2 }))
  await store.save(episode)
  const audioFiles = () => readdir(join(root, episode.id, 'audio'))
  assert.deepEqual(await audioFiles(), [`${quote.audio.id}.wav`])

  // Un tramo movido con el WAV viejo no se guarda.
  quote.songRange = { start: 1.5, end: 3 }
  await assert.rejects(store.save(episode), /no corresponde/)
  const first = quote.audio
  quote.audio = await store.saveSongClip(episode.id, quote.songRange, clip(quote.songRange))
  await store.save(episode)
  assert.deepEqual(await audioFiles(), [`${quote.audio.id}.wav`])
  assert.notEqual(first.id, stale.id)

  // Cambiar de canción borra la anterior y su forma de onda al guardar.
  const other = join(root, 'otra.mp3')
  await writeFile(other, 'otra canción')
  const next = await store.importSong(episode.id, other)
  episode.song = { asset: next, duration: 10 }
  delete quote.songRange
  delete quote.audio
  await store.save(episode)
  assert.deepEqual(await readdir(join(root, episode.id, 'song')), [`${next.id}.mp3`])
  assert.deepEqual(await audioFiles(), [])

  // Pegar un guion copia la canción al episodio nuevo.
  const pasted = newEpisode()
  await store.copySong(episode.id, pasted.id, episode.song)
  pasted.song = { ...episode.song }
  await store.save(pasted)
  assert.deepEqual(await readdir(join(root, pasted.id, 'song')), [`${next.id}.mp3`])
})

test('a cover with a song range appears silent, plays with audio and is cut by changing card', () => {
  const episode = songEpisode()
  episode.cards[0].title = 'Portada con guitarreo'
  episode.cards[0].songRange = { start: 0, end: 6 }
  episode.cards[0].audio = { id: crypto.randomUUID(), name: 'Tramo de la canción.wav', extension: 'wav' }
  validate(episode)
  const published = []
  const recording = new Recording((message) => published.push(message), () => {})
  recording.start(episode)
  assert.equal(recording.stage.card.kind, 'cover')
  assert.equal(recording.stage.audioUrl, `/audio/${episode.cards[0].audio.id}`)
  assert.equal(recording.info.audio, 'idle')
  assert.equal(published.filter(({ type }) => type === 'cue').length, 0)
  const revision = recording.stage.revision
  recording.act('audio')
  const cue = published.at(-1)
  assert.deepEqual([cue.type, cue.cue, cue.playback, cue.revision], ['cue', 'play', 'audio', revision])
  assert.equal(recording.info.audio, 'loading')
  recording.act('next')
  assert.equal(recording.info.audio, 'idle')
  assert.ok(recording.stage.revision > revision)
  assert.equal(published.at(-1).type, 'stage')
  recording.act('previous')
  assert.equal(recording.stage.card.kind, 'cover')
  assert.equal(recording.info.audio, 'idle')
  recording.act('audio')
  assert.equal(published.at(-1).cue, 'play')
})
