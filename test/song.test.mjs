import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { EpisodeStore, newEpisode, validate } from '../dist/store.js'
import { Recording } from '../dist/session.js'
import { clampView, compensate, computePeaks, decodePeaks, dragThreshold, encodePeaks, isDrag, levelGain, limitRange, markAtLimit, maxRangeSeconds, nextUnmarked, panView, peakLevel, pressMark, saturates, songEnd } from '../dist/song.js'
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
  pressMark(state, cards, 16, 120)
  assert.deepEqual(cards[1].songRange, { start: 9.7, end: 16 })
  // Salta la cita que ya tiene tramo y el concepto, que no se marca.
  assert.equal(state.target, 'q3')
  pressMark(state, cards, 60, 120)
  pressMark(state, cards, 66, 120)
  assert.deepEqual(cards[4].songRange, { start: 59.7, end: 66 })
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
    id: crypto.randomUUID(), kind: 'quote', title: '', text: 'Una cita', songRange: { start: 12.3, end: 19 },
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
  assert.doesNotThrow(broken((_, card) => { card.songRange = { start: 594, end: songEnd(600.04) } }))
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
  quote.audio = await store.saveSongClip(episode.id, quote.songRange, 0, clip(quote.songRange))
  const stale = await store.saveSongClip(episode.id, { start: 1, end: 2 }, 0, clip({ start: 1, end: 2 }))
  await store.save(episode)
  const audioFiles = () => readdir(join(root, episode.id, 'audio'))
  assert.deepEqual(await audioFiles(), [`${quote.audio.id}.wav`])

  // Un tramo movido con el WAV viejo no se guarda.
  quote.songRange = { start: 1.5, end: 3 }
  await assert.rejects(store.save(episode), /no corresponde/)
  const first = quote.audio
  quote.audio = await store.saveSongClip(episode.id, quote.songRange, 0, clip(quote.songRange))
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

// ——— Encargo 6 ———

test('the song volume scales the range samples, clips at ±1 and goes together with the fades', () => {
  const quarter = constant(10, 0.25)
  const louder = samples(encodeClip(quarter, 2, 7, false, 6))
  const softer = samples(encodeClip(quarter, 2, 7, false, -6))
  assert.ok(Math.abs(louder[100] / 32767 - 0.5) < 0.002)
  assert.ok(Math.abs(softer[100] / 32767 - 0.125) < 0.002)
  // Con saturación, las muestras quedan recortadas en ±1.
  assert.equal(samples(encodeClip(constant(10, 0.8), 2, 7, false, 12))[100], 32767)
  assert.equal(samples(encodeClip(constant(10, -0.8), 2, 7, false, 12))[100], -32768)
  // Ganancia y fundido juntos: primera y última muestra en cero, la mitad del fundido a la mitad del volumen nuevo.
  const both = samples(encodeClip(quarter, 2, 7, true, 6))
  assert.equal(both[0], 0)
  assert.equal(both.at(-1), 0)
  assert.ok(Math.abs(both[30] / 32767 - 0.25) < 0.002)
  // El audio propio no lleva volumen de canción: sin ganancia queda igual que antes.
  assert.deepEqual(samples(encodeClip(quarter, 2, 7)), samples(encodeClip(quarter, 2, 7, false, 0)))
})

test('Level proposes a rounded gain that leaves the peak near −1 dB, within −12 to +24', () => {
  const peaks = new Uint8Array(3000).fill(20)
  peaks[1234] = 128
  const peak = peakLevel(peaks)
  assert.equal(peak, 128 / 255)
  const gain = levelGain(peak)
  assert.equal(gain, 5)
  assert.ok(Math.abs(20 * Math.log10(peak * Math.pow(10, gain / 20)) + 1) <= 0.5)
  assert.equal(levelGain(1), -1)
  // Encargo 9: el máximo es +24 (era +12).
  assert.equal(levelGain(0.01), 24)
  assert.equal(levelGain(0), 0)
  assert.equal(saturates(peak, 5), false)
  assert.equal(saturates(peak, 7), true)
  assert.equal(saturates(1, 0), false)
})

test('validation accepts whole decibels from −12 to +24 and an episode without a volume', () => {
  const withGain = (gain) => () => { const episode = songEpisode(); episode.song.gain = gain; validate(episode) }
  for (const gain of [25, -13, 2.5, '3', Number.NaN]) assert.throws(withGain(gain), /canción/)
  for (const gain of [24, 13, 12, -12, 0, 4]) assert.doesNotThrow(withGain(gain))
  const old = songEpisode()
  delete old.song.gain
  assert.doesNotThrow(() => validate(old))
})

test('changing the song volume regenerates every range WAV and leaves no orphans', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'margen-song-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const store = new EpisodeStore(root)
  const episode = newEpisode()
  const file = join(root, 'cancion.mp3')
  await writeFile(file, 'no es audio de verdad')
  const asset = await store.importSong(episode.id, file)
  episode.song = { asset, duration: 10 }
  const cover = episode.cards[0]
  cover.songRange = { start: 0, end: 2 }
  const quote = { id: crypto.randomUUID(), kind: 'quote', title: '', text: 'Cita', songRange: { start: 3, end: 6 } }
  episode.cards.splice(1, 0, quote)
  const ranged = [cover, quote]
  const regenerate = async (gain) => {
    for (const card of ranged) card.audio = await store.saveSongClip(episode.id, card.songRange, gain, encodeClip(constant(10), card.songRange.start, card.songRange.end, true, gain))
  }
  await regenerate(0)
  await store.save(episode)
  const audioFiles = async () => (await readdir(join(root, episode.id, 'audio'))).sort()
  const before = await audioFiles()
  assert.equal(before.length, 2)

  // Subir el volumen sin regenerar los WAV no se guarda.
  episode.song.gain = 4
  await assert.rejects(store.save(episode), /volumen/)
  await regenerate(4)
  await store.save(episode)
  const after = await audioFiles()
  assert.deepEqual(after, ranged.map((card) => `${card.audio.id}.wav`).sort())
  assert.equal(after.some((name) => before.includes(name)), false)
  assert.equal((await store.load(episode.id)).song.gain, 4)
})

test('a move of less than 4 px is a click and dragging never takes the view past the song', () => {
  assert.equal(dragThreshold, 4)
  assert.equal(isDrag(3, 0), false)
  assert.equal(isDrag(2, 2), false)
  assert.equal(isDrag(4, 0), true)
  assert.equal(isDrag(-3, 3), true)
  const duration = 1500
  assert.deepEqual(panView({ start: 10, span: 30 }, -60, duration), { start: 0, span: 30 })
  assert.deepEqual(panView({ start: 1460, span: 30 }, 100, duration), { start: 1470, span: 30 })
  assert.deepEqual(panView({ start: 100, span: 30 }, 25.5, duration), { start: 125.5, span: 30 })
  assert.deepEqual(clampView({ start: -5, span: 4000 }, duration), { start: 0, span: 1500 })
  for (let step = 0; step < 200; step++) {
    const view = panView({ start: Math.random() * duration, span: 2 + Math.random() * 600 }, (Math.random() - 0.5) * 4000, duration)
    assert.ok(view.start >= 0 && view.start + view.span <= duration + 1e-9)
  }
})

// Encargo 7: ningún tramo de la canción pasa de 7 s (11 hasta el 18-12-2026, 9 hasta el 21-12-2026).
const markCards = () => [
  { id: 'q1', kind: 'quote', title: '', text: 'Primera' },
  { id: 'q2', kind: 'quote', title: '', text: 'Segunda' },
]

test('a second M later than start + 7 s ends the range at start + 7 s', () => {
  assert.equal(maxRangeSeconds, 7)
  const cards = markCards()
  const state = { target: 'q1' }
  pressMark(state, cards, 10.3, 120)
  assert.equal(state.pending, 10)
  assert.equal(pressMark(state, cards, 25, 120), 'end')
  assert.deepEqual(cards[0].songRange, { start: 10, end: 17 })
  assert.equal(state.shortened, true)
  assert.equal(state.target, 'q2')
  // Una segunda M justo a los 7 s no se acorta.
  pressMark(state, cards, 40.3, 120)
  pressMark(state, cards, 47, 120)
  assert.deepEqual(cards[1].songRange, { start: 40, end: 47 })
  assert.equal(state.shortened, false)
})

test('without a second M, reaching start + 7 s closes the range there and moves to the next card', () => {
  const cards = markCards()
  const state = { target: 'q1' }
  assert.equal(markAtLimit(state, cards, 15, 120), false)
  pressMark(state, cards, 10.3, 120)
  assert.equal(markAtLimit(state, cards, 16.95, 120), false)
  assert.equal(cards[0].songRange, undefined)
  assert.equal(markAtLimit(state, cards, 17.02, 120), true)
  assert.deepEqual(cards[0].songRange, { start: 10, end: 17 })
  assert.equal(state.pending, undefined)
  assert.equal(state.target, 'q2')
  assert.equal(state.shortened, true)
  assert.equal(markAtLimit(state, cards, 22, 120), false)
})

test('moving or typing an edge never leaves a range longer than 7 s', () => {
  // Final arrastrado o escrito en 30,0 con inicio 10,0.
  assert.deepEqual(limitRange({ start: 10, end: 30 }), { range: { start: 10, end: 17 }, shortened: true })
  // Inicio movido de 10,0 a 5,0 con final 17,0: el final lo acompaña.
  assert.deepEqual(limitRange({ start: 5, end: 17 }), { range: { start: 5, end: 12 }, shortened: true })
  assert.deepEqual(limitRange({ start: 10, end: 17 }), { range: { start: 10, end: 17 }, shortened: false })
  assert.deepEqual(limitRange({ start: 0.3, end: 12 }), { range: { start: 0.3, end: 7.3 }, shortened: true })
})

test('a range of exactly 7.0 s is accepted and one of 7.1 s is rejected when saving', async (t) => {
  const exact = songEpisode()
  exact.cards[1].songRange = { start: 12.3, end: 19.3 }
  assert.doesNotThrow(() => validate(exact))
  const long = songEpisode()
  long.cards[1].songRange = { start: 12.3, end: 19.4 }
  assert.throws(() => validate(long), /7 s/)
  const root = await mkdtemp(join(tmpdir(), 'margen-song-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  await assert.rejects(new EpisodeStore(root).save(long), /7 s/)
})

test('an episode saved with the old 9 s or 11 s cap opens with those ranges shortened to start + 7 s', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'margen-song-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const episode = songEpisode()
  const cover = episode.cards[0]
  cover.songRange = { start: 0.4, end: 9.4 }
  cover.audio = { id: crypto.randomUUID(), name: 'Tramo de la canción.wav', extension: 'wav' }
  episode.cards[1].songRange = { start: 12.3, end: 23.3 }
  episode.cards.splice(2, 0, {
    id: crypto.randomUUID(), kind: 'quote', title: '', text: 'Corta', songRange: { start: 30, end: 36.5 },
    audio: { id: crypto.randomUUID(), name: 'Tramo de la canción.wav', extension: 'wav' },
  })
  await mkdir(join(root, episode.id), { recursive: true })
  await writeFile(join(root, episode.id, 'episode.json'), JSON.stringify(episode))
  const store = new EpisodeStore(root)
  const { episode: opened, shortened } = await store.open(episode.id)
  assert.deepEqual(shortened, [cover.id, episode.cards[1].id])
  assert.deepEqual(opened.cards[0].songRange, { start: 0.4, end: 7.4 })
  assert.deepEqual(opened.cards[1].songRange, { start: 12.3, end: 19.3 })
  // El tramo que ya cabía en 7 s no cambia.
  assert.deepEqual(opened.cards[2].songRange, { start: 30, end: 36.5 })
  assert.deepEqual((await store.load(episode.id)).cards[1].songRange, { start: 12.3, end: 19.3 })
  assert.equal((await store.list()).find((item) => item.id === episode.id).title, 'Episodio sin título')
})

test('a click fills the chosen edge with the exact tenth and asks for the missing one', async () => {
  const { placeEdge } = await import('../dist/song.js')
  assert.deepEqual(placeEdge({}, 'start', 12.34, 60), { range: { start: 12.3 }, next: 'end', shortened: false })
  assert.deepEqual(placeEdge({ start: 12.3 }, 'end', 16.18, 60), { range: { start: 12.3, end: 16.2 }, shortened: false })
  assert.deepEqual(placeEdge({}, 'end', 16.2, 60), { range: { end: 16.2 }, next: 'start', shortened: false })
  assert.deepEqual(placeEdge({ end: 16.2 }, 'start', 12, 60), { range: { start: 12, end: 16.2 }, next: 'end', shortened: false })
})

test('a clicked range never passes 7 s nor the song, and the end never lands before the start', async () => {
  const { placeEdge, validSongRange } = await import('../dist/song.js')
  assert.deepEqual(placeEdge({ start: 10 }, 'end', 25, 60), { range: { start: 10, end: 17 }, shortened: true })
  assert.deepEqual(placeEdge({ start: 20, end: 24 }, 'start', 3, 60), { range: { start: 3, end: 10 }, next: 'end', shortened: true })
  assert.equal(placeEdge({ start: 10, end: 14 }, 'end', 9, 60), undefined)
  assert.equal(placeEdge({ start: 10, end: 14 }, 'end', 10.04, 60), undefined)
  for (let at = 0; at <= 31; at += 0.37) for (const which of ['start', 'end']) {
    const placed = placeEdge({ start: 10, end: 14 }, which, at, 30.02)
    if (placed) assert.ok(validSongRange(placed.range, 30.02), `${which} ${at}`)
  }
})

test('clicking a start past the end moves the whole range keeping its length', async () => {
  const { placeEdge } = await import('../dist/song.js')
  assert.deepEqual(placeEdge({ start: 10, end: 14.5 }, 'start', 30, 60).range, { start: 30, end: 34.5 })
  assert.deepEqual(placeEdge({ start: 10, end: 14.5 }, 'start', 58, 60).range, { start: 58, end: 60 })
})
