import assert from 'node:assert/strict'
import { test } from 'node:test'
import { RemoteControl } from '../dist/remote.js'
import { Recording } from '../dist/session.js'
import { newEpisode } from '../dist/store.js'

test('the paired remote controls only the current stage and revokes its code on shutdown', async (t) => {
  const recording = new Recording(() => {}, () => {})
  const remote = new RemoteControl(recording)
  t.after(() => remote.stop())
  await assert.rejects(remote.start('127.0.0.1', 0), /modo grabación/)
  const episode = newEpisode()
  episode.cards.splice(1, 0, { id: crypto.randomUUID(), kind: 'quote', title: 'Fuente', text: 'Una cita', highlight: { start: 4, end: 8 } })
  recording.start(episode)
  const first = await remote.start('127.0.0.1', 0)
  assert.match(first.code, /^\d{6}$/)
  const url = `http://${first.address}`
  const pair = (host, code) => fetch(`${host}/pair`, { method: 'POST', headers: { 'X-Margen-Code': code } })
  const joined = await (await pair(url, first.code)).json()
  const { token } = joined
  assert.match(token, /^[0-9a-f]{64}$/)
  const request = (path, revision, key = token) => fetch(url + path, {
    method: revision === undefined ? 'GET' : 'POST',
    headers: { 'X-Margen-Token': key, 'X-Margen-Revision': String(revision) },
  })
  assert.equal((await request('/status', undefined, first.code)).status, 403)
  const initial = await (await request('/status')).json()
  assert.equal(initial.index, 0)
  assert.equal(initial.token, undefined)
  assert.equal((await request('/stop', initial.revision)).status, 404)
  assert.equal((await request('/next', initial.revision, 'wrong-code')).status, 403)
  const quote = await (await request('/next', initial.revision)).json()
  assert.equal(quote.index, 1)
  assert.equal(quote.canHighlight, true)
  assert.equal((await request('/next', initial.revision)).status, 409)
  assert.equal(recording.info.index, 1)
  assert.equal((await (await request('/highlight', quote.revision)).json()).highlighted, true)
  assert.equal((await (await request('/visibility', quote.revision)).json()).hidden, true)
  assert.equal(recording.info.audio, 'idle')
  for (let attempt = 0; attempt < 5; attempt++) assert.equal((await pair(url, '000000')).status, 403)
  assert.equal((await pair(url, first.code)).status, 429)
  assert.equal((await request('/status')).status, 200)
  remote.stop()
  const second = await remote.start('127.0.0.1', 0)
  const revoked = await fetch(`http://${second.address}/status`, { headers: { 'X-Margen-Token': token } })
  assert.equal(revoked.status, 403)
  assert.equal((await pair(`http://${second.address}`, second.code)).status, 200)
})
