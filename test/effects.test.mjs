import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { EpisodeStore, newEpisode } from '../dist/store.js'
import { entranceEffect, farewellIcon, standardWidth } from '../dist/model.js'
import { newMiddleCard, scriptEpisodeCards } from '../dist/script-episode.js'
import { buildScript } from '../dist/script-import.js'
import { scriptFragments } from '../dist/script-html.js'

async function withStore(run) {
  const root = await mkdtemp(join(tmpdir(), 'margen-'))
  try {
    await run(new EpisodeStore(root), root)
  } finally {
    await rm(root, { recursive: true, force: true })
  }
}

test('an episode saved before the new effects opens, validates and keeps its values', () => withStore(async (store, root) => {
  const episode = {
    version: 1, id: crypto.randomUUID(), appearance: { size: 36, opacity: 78, palette: 'graphite', cameraOpening: true },
    cards: [
      { id: crypto.randomUUID(), kind: 'cover', title: 'Reyes que no quieren reyes', text: 'Un subtítulo', entranceEffect: 'editorial' },
      { id: crypto.randomUUID(), kind: 'quote', title: '', text: 'Una cita con frase', highlight: { start: 4, end: 8 }, variant: 'pagina' },
      { id: crypto.randomUUID(), kind: 'image', title: 'Una foto', text: '', entranceEffect: 'gallery' },
      { id: crypto.randomUUID(), kind: 'video', title: '', text: '', coverEffect: undefined, entranceEffect: 'gallery' },
      { id: crypto.randomUUID(), kind: 'farewell', title: 'Gracias por acompañarme', text: '' },
    ],
  }
  delete episode.cards[3].coverEffect
  await mkdir(join(root, episode.id), { recursive: true })
  await writeFile(join(root, episode.id, 'episode.json'), JSON.stringify(episode))
  const loaded = await store.load(episode.id)
  assert.deepEqual(loaded, episode)
  assert.equal(loaded.appearance.frame, undefined)
  assert.equal(loaded.cards[1].highlightMode, undefined)
  assert.equal(entranceEffect(loaded.cards[0]), 'editorial')
  assert.equal(entranceEffect(loaded.cards[2]), 'gallery')
  await store.save(loaded)
  assert.deepEqual(JSON.parse(await readFile(join(root, episode.id, 'episode.json'), 'utf8')), episode)
}))

test('validation accepts the new effects, the marker and the vignette frame, and rejects unknown values', () => withStore(async (store) => {
  const episode = newEpisode()
  const [cover, farewell] = episode.cards
  const middle = (card) => ({ ...episode, cards: [cover, card, farewell] })
  const quote = { id: crypto.randomUUID(), kind: 'quote', title: '', text: 'Una cita con frase', highlight: { start: 4, end: 8 } }
  const image = { id: crypto.randomUUID(), kind: 'image', title: '', text: '' }
  const video = { id: crypto.randomUUID(), kind: 'video', title: '', text: '' }
  await store.save({ ...episode, cards: [{ ...cover, entranceEffect: 'apertura' }, farewell] })
  await store.save(middle({ ...image, entranceEffect: 'revelado' }))
  await store.save(middle({ ...video, entranceEffect: 'revelado' }))
  await store.save(middle({ ...quote, highlightMode: 'marker' }))
  await store.save(middle({ ...quote, highlightMode: 'underline' }))
  await store.save(middle({ ...quote, highlightMode: 'expand' }))
  await store.save({ ...episode, appearance: { ...episode.appearance, frame: 'vineta' } })
  await assert.rejects(store.save({ ...episode, appearance: { ...episode.appearance, frame: 'otro' } }), /estilo del episodio/)
  await assert.rejects(store.save(middle({ ...quote, highlightMode: 'otro' })), /efecto de la frase/)
  await assert.rejects(store.save(middle({ ...image, entranceEffect: 'apertura' })), /apertura requiere una portada/)
  await assert.rejects(store.save({ ...episode, cards: [{ ...cover, entranceEffect: 'revelado' }, farewell] }), /revelado de copia/)
  await assert.rejects(store.save(middle({ ...quote, entranceEffect: 'revelado' })), /revelado de copia/)
}))

test('a new episode and new cards are born with the new effects', () => {
  const [cover, farewell] = newEpisode().cards
  assert.equal(cover.entranceEffect, 'apertura')
  assert.equal(farewell.kind, 'farewell')
  assert.deepEqual(newMiddleCard('quote', 'id'), { id: 'id', kind: 'quote', title: '', text: '', variant: 'grafito', highlightMode: 'marker' })
  assert.equal(newMiddleCard('image', 'id').entranceEffect, 'revelado')
  assert.equal(newMiddleCard('video', 'id').entranceEffect, 'revelado')
  assert.equal(newMiddleCard('concept', 'id').entranceEffect, undefined)
})

test('Pegar guion builds the cover with Apertura and every quote with the marker', () => {
  const [cover, farewell] = newEpisode().cards
  let next = 0
  const cards = scriptEpisodeCards(cover, farewell, 'Reyes que no quieren reyes', [{ texto: 'Primera cita' }, { texto: 'Segunda\nen dos versos' }],
    () => `cita-${++next}`)
  assert.deepEqual(cards[0], { ...cover, title: 'Reyes que no quieren reyes', text: '', entranceEffect: 'apertura' })
  assert.deepEqual(cards.slice(1, -1).map(({ id, kind, text, highlightMode }) => ({ id, kind, text, highlightMode })), [
    { id: 'cita-1', kind: 'quote', text: 'Primera cita', highlightMode: 'marker' },
    { id: 'cita-2', kind: 'quote', text: 'Segunda\nen dos versos', highlightMode: 'marker' },
  ])
  assert.ok(cards.slice(1, -1).every((card) => typeof card.variant === 'string'))
  assert.equal(cards.at(-1), farewell)
})

// Igual que en script-import.test.mjs: necesita un DOMParser real, que Node no trae.
test('Pegar guion on the real Google Docs clipboard sample gives Apertura and the marker', { skip: typeof DOMParser === 'undefined' && 'Node no trae DOMParser' }, async () => {
  const html = await readFile(new URL('./fixtures/guion-clipboard.html', import.meta.url), 'utf8')
  const script = buildScript(scriptFragments(html, new DOMParser()))
  const [cover, farewell] = newEpisode().cards
  const cards = scriptEpisodeCards(cover, farewell, script.titulo, script.citas)
  assert.equal(cards[0].entranceEffect, 'apertura')
  assert.equal(cards.length, script.citas.length + 2)
  assert.ok(script.citas.length > 0)
  assert.ok(cards.slice(1, -1).every((card) => card.kind === 'quote' && card.highlightMode === 'marker'))
})

test('the Apertura cover and the farewell keep the study widths with the default episode width', () => {
  const appearance = { size: 36, opacity: 78 }
  assert.equal(standardWidth({ id: 'a', kind: 'cover', title: '', text: '', entranceEffect: 'apertura' }, appearance), 52)
  assert.equal(standardWidth({ id: 'a', kind: 'cover', title: '', text: '', entranceEffect: 'editorial' }, appearance), 48)
  assert.equal(standardWidth({ id: 'a', kind: 'farewell', title: '', text: '' }, appearance), 40)
  assert.equal(standardWidth({ id: 'a', kind: 'image', title: '', text: '' }, appearance), 36)
})

test('the farewell thanks for watching and sharing and ends with an icon chosen in the editor', () => withStore(async (store) => {
  const episode = newEpisode()
  const [cover, farewell] = episode.cards
  assert.equal(farewell.title, 'Gracias por acompañarme, y por compartir este video')
  // Un episodio nuevo termina con la flecha de compartir, como dice su frase.
  assert.equal(farewell.farewellIcon, 'share')
  // Una despedida guardada antes de que existiera el ícono sigue sin ninguno.
  assert.equal(farewellIcon({ ...farewell, farewellIcon: undefined }), 'none')
  for (const icon of ['share', 'bell', 'hands', 'thumbs', 'none']) {
    await store.save({ ...episode, cards: [cover, { ...farewell, farewellIcon: icon }] })
    assert.equal(farewellIcon((await store.load(episode.id)).cards[1]), icon)
  }
  await assert.rejects(store.save({ ...episode, cards: [cover, { ...farewell, farewellIcon: 'youtube' }] }), /ícono de la despedida/)
  await assert.rejects(store.save({ ...episode, cards: [{ ...cover, farewellIcon: 'bell' }, farewell] }), /ícono de la despedida/)
}))
