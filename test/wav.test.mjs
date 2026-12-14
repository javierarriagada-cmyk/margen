import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { EpisodeStore, newEpisode } from '../dist/store.js'
import { encodeClip } from '../dist/wav.js'

test('a trimmed stereo clip keeps exactly the selected samples and saves as local WAV', async (t) => {
  const directory = await mkdtemp(join(tmpdir(), 'margen-wav-'))
  t.after(() => rm(directory, { recursive: true, force: true }))
  const store = new EpisodeStore(directory)
  const episode = newEpisode()
  const samples = [Float32Array.of(0, -.5, 1, 0), Float32Array.of(0, .5, -1, 0)]
  const wave = encodeClip({ length: 4, numberOfChannels: 2, sampleRate: 8000, getChannelData: (channel) => samples[channel] }, 1 / 8000, 3 / 8000)
  const data = new DataView(wave)
  assert.equal(data.getUint16(22, true), 2)
  assert.equal(data.getUint32(40, true), 8)
  assert.deepEqual([44, 46, 48, 50].map((offset) => data.getInt16(offset, true)), [-16384, 16383, 32767, -32768])
  const audio = await store.saveClip(episode.id, wave)
  episode.cards.splice(1, 0, { id: crypto.randomUUID(), kind: 'quote', title: '', text: 'Cita', audio })
  await store.save(episode)
  assert.deepEqual((await store.load(episode.id)).cards[1].audio, audio)
  assert.deepEqual(await store.readAudio(episode.id, audio), new Uint8Array(wave))
})
