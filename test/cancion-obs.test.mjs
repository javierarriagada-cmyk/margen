// Encargo 9: la canción desde una grabación de OBS, el volumen nivelado al elegirla y «Pegar tiempos».
// Solo lógica: lo que se ve y lo que suena lo juzga Javier.
import assert from 'node:assert/strict'
import { mkdtemp, readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { EpisodeStore, newEpisode } from '../dist/store.js'
import { maxClipBytes, maxSongBytes } from '../dist/model.js'
import { gainMax, levelGain, leveledSong, replaceSong, validGain } from '../dist/song.js'
import { applyPastedTimes, parseClock, parsePastedTimes, pastedSummary } from '../dist/song-times.js'
import { matroskaHasVideo, songSourceKind, wavName } from '../dist/song-source.js'
import { encodeSong, songTooLong } from '../dist/wav.js'

// Un episodio con portada y tres citas (la 2 ya tiene tramo) y una canción de 7 min 30 s.
function episodeWithQuotes() {
  const episode = newEpisode()
  const quote = (text, songRange) => ({ id: crypto.randomUUID(), kind: 'quote', title: '', text, ...(songRange ? { songRange } : {}) })
  episode.cards.splice(1, 0, quote('Primera'), { id: crypto.randomUUID(), kind: 'concept', title: 'Idea', text: '' },
    quote('Segunda', { start: 30, end: 34.5 }), quote('Tercera'))
  episode.song = { asset: { id: crypto.randomUUID(), name: 'Grabación.wav', extension: 'wav' }, duration: 450 }
  return episode
}
const quotes = (episode) => episode.cards.filter((card) => card.kind === 'quote')

// ——— Pegar tiempos ———

test('every time format is read: seconds, m:ss and h:mm:ss, comma or dot, with one optional tenth', () => {
  assert.equal(parseClock('72,5'), 72.5)
  assert.equal(parseClock('72.5'), 72.5)
  assert.equal(parseClock('78'), 78)
  assert.equal(parseClock('0:12,3'), 12.3)
  assert.equal(parseClock('1:12'), 72)
  assert.equal(parseClock('1:05.2'), 65.2)
  assert.equal(parseClock('1:02:05,4'), 3725.4)
  assert.equal(parseClock('0:00:09'), 9)
  assert.equal(typeof parseClock('1:5'), 'string')
  assert.equal(typeof parseClock('1:65'), 'string')
  assert.equal(typeof parseClock('72,55'), 'string')
})

test('pasted lines accept P, quote numbers, a hyphen, an en or em dash or only spaces, and skip empty lines', () => {
  const episode = episodeWithQuotes()
  const [first, second, third] = quotes(episode)
  const text = ['P  0:12,3 - 0:19,0', '', '1  1:05,2 - 1:12', '   ', '2\t72,5 – 78,1', 'p 1:00:00 — 1:00:04', '3 200 205,5'].join('\n')
  const longer = { ...episode.song, duration: 4000 }
  const { ranges, errors } = parsePastedTimes(text, episode.cards, longer.duration)
  assert.deepEqual(errors, [{ line: 6, message: 'la portada ya está en la línea 1.' }])
  assert.deepEqual(ranges.map(({ line, cardId, range }) => ({ line, cardId, range })), [
    { line: 1, cardId: episode.cards[0].id, range: { start: 12.3, end: 19 } },
    { line: 3, cardId: first.id, range: { start: 65.2, end: 72 } },
    { line: 5, cardId: second.id, range: { start: 72.5, end: 78.1 } },
    { line: 7, cardId: third.id, range: { start: 200, end: 205.5 } },
  ])
  // Windows pega con \r\n: las líneas se cuentan igual.
  const crlf = parsePastedTimes('P 1 - 2\r\n\r\n1 3 - 4', episode.cards, 450)
  assert.deepEqual(crlf.ranges.map((item) => item.line), [1, 3])
})

test('each kind of error comes with its line number and its reason', () => {
  const episode = episodeWithQuotes()
  const text = [
    'Portada 0:12 - 0:19',  // 1: no se entiende
    '1 0:12 a 0:19',        // 2: no se entiende
    '9 0:12 - 0:19',        // 3: no existe la cita 9
    '1 0:20 - 0:25',        // 4: bien
    '1 0:40 - 0:45',        // 5: cita repetida
    '2 0:30 - 0:30',        // 6: el final no es posterior
    '3 0:50 - 0:44',        // 7: el final no es posterior
    'P 7:28 - 7:31',        // 8: fuera de la canción (7:30,0)
    'P 1:65 - 1:70',        // 9: segundos de más
    'P 12,34 - 13',         // 10: más de una décima
  ].join('\n')
  const { ranges, errors } = parsePastedTimes(text, episode.cards, 450)
  assert.deepEqual(ranges.map((item) => item.line), [4])
  assert.deepEqual(errors.map((item) => item.line), [1, 2, 3, 5, 6, 7, 8, 9, 10])
  const reason = (line) => errors.find((item) => item.line === line).message
  assert.match(reason(1), /no se entiende/)
  assert.match(reason(2), /no se entiende/)
  assert.match(reason(3), /no hay cita 9 \(el episodio tiene 3\)/)
  assert.match(reason(5), /la cita 1 ya está en la línea 4/)
  assert.match(reason(6), /después del inicio/)
  assert.match(reason(7), /después del inicio/)
  assert.match(reason(8), /pasa del largo de la canción \(7:30,0\)/)
  assert.match(reason(9), /00 a 59/)
  assert.match(reason(10), /más de una décima/)
})

test('a pasted range longer than 7 s is cut to start + 7 s, a different range replaces the old one and the rest keep theirs', () => {
  const episode = episodeWithQuotes()
  const [first, second, third] = quotes(episode)
  third.songRange = { start: 100, end: 104 }
  const audio = { id: crypto.randomUUID(), name: 'Tramo de la canción.wav', extension: 'wav' }
  second.audio = audio
  const parsed = parsePastedTimes('1 10 - 25\n2 40 - 44,5', episode.cards, 450)
  assert.deepEqual(parsed.errors, [])
  assert.equal(parsed.ranges[0].shortened, true)
  assert.deepEqual(parsed.ranges[0].range, { start: 10, end: 17 })
  assert.equal(parsed.ranges[0].replaces, undefined)
  assert.deepEqual(parsed.ranges[1].replaces, { start: 30, end: 34.5 })
  assert.deepEqual(pastedSummary(parsed), [
    'Se reconocieron 2 tramos.',
    'Reemplazan el tramo que tenían: la cita 2.',
    'Se acortan a 7 s: la cita 1.',
  ])
  const changed = applyPastedTimes(episode.cards, parsed)
  assert.deepEqual(changed.map((card) => card.id), [first.id, second.id])
  assert.deepEqual(first.songRange, { start: 10, end: 17 })
  assert.deepEqual(second.songRange, { start: 40, end: 44.5 })
  // El WAV viejo queda en la tarjeta hasta que el editor genere el nuevo antes de guardar; el almacén rechaza
  // guardar un tramo con un WAV que no le corresponde (lo prueba song.test.mjs).
  assert.equal(second.audio, audio)
  assert.deepEqual(third.songRange, { start: 100, end: 104 })
  assert.equal(episode.cards[0].songRange, undefined)
  // Pegar el mismo tramo que ya tiene no cuenta como cambio ni como reemplazo.
  const again = parsePastedTimes('2 40 - 44,5', episode.cards, 450)
  assert.equal(again.ranges[0].replaces, undefined)
  assert.deepEqual(applyPastedTimes(episode.cards, again), [])
})

test('with a single error nothing is applied', () => {
  const episode = episodeWithQuotes()
  const before = structuredClone(episode.cards)
  const parsed = parsePastedTimes('P 1 - 4\n1 10 - 14\n7 20 - 24', episode.cards, 450)
  assert.equal(parsed.ranges.length, 2)
  assert.equal(parsed.errors.length, 1)
  assert.deepEqual(applyPastedTimes(episode.cards, parsed), [])
  assert.deepEqual(episode.cards, before)
})

// ——— Volumen nivelado al elegir ———

test('levelling a −16.7 dB peak gives +16, and a volume of 24 is valid but 25 is not', () => {
  assert.equal(gainMax, 24)
  assert.equal(levelGain(Math.pow(10, -16.7 / 20)), 16)
  // La forma de onda guarda el pico en 0..255: se nivela igual desde ahí.
  const values = new Uint8Array(1000).fill(4)
  values[500] = Math.round(Math.pow(10, -16.7 / 20) * 255)
  const asset = { id: crypto.randomUUID(), name: 'Grabación OBS.wav', extension: 'wav' }
  assert.deepEqual(leveledSong(asset, 'x.peaks', 450, values), { asset, peaks: 'x.peaks', duration: 450, gain: 16 })
  // Una canción que ya llega a −1 dB queda sin el dato, como cuando se deja en 0 dB en el panel.
  assert.equal('gain' in leveledSong(asset, undefined, 450, new Uint8Array([Math.round(Math.pow(10, -1 / 20) * 255)])), false)
  assert.equal(validGain(24), true)
  assert.equal(validGain(25), false)
  assert.equal(validGain(-12), true)
  assert.equal(validGain(-13), false)
})

// ——— El sonido de un video como canción ———

test('the sound of a video is written as a 16-bit WAV with its channels and sample rate', async () => {
  const left = new Float32Array([0, 0.5, -0.5, 1, -1, 2])
  const right = new Float32Array([0.25, -0.25, 0, 0, 0, -2])
  const wav = await encodeSong({ length: 6, numberOfChannels: 2, sampleRate: 48000, getChannelData: (channel) => [left, right][channel] })
  const view = new DataView(wav)
  assert.equal(wav.byteLength, 44 + 6 * 2 * 2)
  assert.equal(view.getUint16(22, true), 2)
  assert.equal(view.getUint32(24, true), 48000)
  assert.equal(view.getUint16(34, true), 16)
  const sample = (frame, channel) => view.getInt16(44 + (frame * 2 + channel) * 2, true)
  assert.deepEqual([0, 1, 2, 3, 4, 5].map((frame) => sample(frame, 0)), [0, 16383, -16384, 32767, -32768, 32767])
  assert.deepEqual([0, 1, 5].map((frame) => sample(frame, 1)), [8191, -8192, -32768])
})

test('a song WAV over 128 MB is accepted and one over maxSongBytes is refused before it is written', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'margen-obs-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const store = new EpisodeStore(root)
  const episode = newEpisode()
  // 130 MB de silencio en estéreo: más que el tope de un tramo (128 MB), menos que el de una canción.
  const frames = Math.ceil((130 * 1024 * 1024) / 4)
  const silence = new Float32Array(frames)
  const wav = await encodeSong({ length: frames, numberOfChannels: 2, sampleRate: 48000, getChannelData: () => silence })
  assert.ok(wav.byteLength > maxClipBytes)
  const asset = await store.saveSongWav(episode.id, 'Grabación OBS.wav', wav)
  assert.deepEqual(asset, { id: asset.id, name: 'Grabación OBS.wav', extension: 'wav' })
  assert.deepEqual(await readdir(join(root, episode.id, 'song')), [`${asset.id}.wav`])
  // El tope de los tramos no subió.
  await assert.rejects(store.saveClip(episode.id, wav), /fuera de rango/)
  // Una canción que pasaría de 1 GiB se rechaza antes de reservar la memoria.
  const huge = Math.floor(maxSongBytes / 4) + 1
  await assert.rejects(encodeSong({ length: huge, numberOfChannels: 2, sampleRate: 48000, getChannelData: () => { throw new Error('no debía leerse') } }),
    (error) => error.message === songTooLong)
})

test('if choosing a song fails, the episode keeps its song and its ranges and no half-written file is left', async (t) => {
  const episode = episodeWithQuotes()
  const audio = { id: crypto.randomUUID(), name: 'Tramo de la canción.wav', extension: 'wav' }
  quotes(episode)[1].audio = audio
  const before = structuredClone(episode)
  await assert.rejects(replaceSong(episode, async () => { throw new Error('No se pudo leer el sonido de este video.') }), /sonido/)
  assert.deepEqual(episode, before)

  // Un WAV que no quedó bien no se guarda: la carpeta de la canción queda sin archivos.
  const root = await mkdtemp(join(tmpdir(), 'margen-obs-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const store = new EpisodeStore(root)
  const broken = new ArrayBuffer(1000)
  await assert.rejects(store.saveSongWav(episode.id, 'Grabación.wav', broken), /WAV válido/)
  assert.deepEqual(await readdir(join(root, episode.id, 'song')).catch(() => []), [])

  // Cuando sale bien, la canción nueva reemplaza a la anterior y se quitan los tramos viejos.
  const next = { asset: { id: crypto.randomUUID(), name: 'Otra.wav', extension: 'wav' }, duration: 300, gain: 16 }
  const cleared = await replaceSong(episode, async () => next)
  assert.equal(cleared.length, 1)
  assert.equal(episode.song, next)
  assert.ok(episode.cards.every((card) => !card.songRange && !card.audio))
})

// Elemento EBML con tamaño de 1 byte (o desconocido, como en las grabaciones en vivo).
const ebml = (id, payload = [], unknown = false) => [...id, ...(unknown ? [0x01, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff] : [0x80 | payload.length]), ...payload]
const webm = (...types) => Uint8Array.from([
  ...ebml([0x1a, 0x45, 0xdf, 0xa3], ebml([0x42, 0x82], [0x77, 0x65, 0x62, 0x6d])),
  ...ebml([0x18, 0x53, 0x80, 0x67], [
    ...ebml([0x15, 0x49, 0xa9, 0x66], ebml([0x2a, 0xd7, 0xb1], [0x0f, 0x42, 0x40])),
    ...ebml([0x16, 0x54, 0xae, 0x6b], types.flatMap((type) => ebml([0xae], [...ebml([0xd7], [1]), ...ebml([0x83], [type])]))),
    ...ebml([0x1f, 0x43, 0xb6, 0x75], [0xe7, 0x81, 0x00]),
  ], true),
])

test('Elegir canción takes the sound of mp4, mkv, mov and webm with video, and keeps audio-only webm as today', () => {
  assert.equal(songSourceKind('mp4'), 'video')
  assert.equal(songSourceKind('MKV'), 'video')
  assert.equal(songSourceKind('mov'), 'video')
  assert.equal(songSourceKind('mp3'), 'audio')
  assert.equal(songSourceKind('flac'), 'audio')
  assert.equal(songSourceKind('exe'), 'unsupported')
  assert.equal(matroskaHasVideo(webm(2)), false)
  assert.equal(matroskaHasVideo(webm(2, 1)), true)
  assert.equal(songSourceKind('webm', webm(2)), 'audio')
  assert.equal(songSourceKind('webm', webm(1, 2)), 'video')
  // Si no se puede saber (dañado, cortado o sin leer), se saca el sonido: nunca se guarda un video como canción.
  assert.equal(matroskaHasVideo(webm(2).subarray(0, 30)), undefined)
  assert.equal(songSourceKind('webm', new Uint8Array([1, 2, 3])), 'video')
  assert.equal(songSourceKind('webm'), 'video')
  assert.equal(wavName('Grabación 2026-12-21 18-04-11.mkv'), 'Grabación 2026-12-21 18-04-11.wav')
  assert.equal(wavName('.mp4'), 'Canción.wav')
})
