import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'
import { EpisodeStore, newEpisode } from '../dist/store.js'
import { farewellLayout, farewellLayouts, withFarewellLayout } from '../dist/model.js'
import { Recording } from '../dist/session.js'
import { OverlayServer } from '../dist/server.js'

// Encargo 10: composición de la despedida con espacio para la pantalla final de YouTube.

async function withStore(run) {
  const root = await mkdtemp(join(tmpdir(), 'margen-'))
  try {
    await run(new EpisodeStore(root), root)
  } finally {
    await rm(root, { recursive: true, force: true })
  }
}

test('a new episode starts with the YouTube end screen and a saved one without the field keeps the curtain', () => withStore(async (store, root) => {
  assert.deepEqual(Object.keys(farewellLayouts).sort(), ['pantalla-final', 'telon'])
  const fresh = newEpisode()
  assert.equal(fresh.cards.at(-1).farewellLayout, 'pantalla-final')
  assert.equal(farewellLayout(fresh.cards.at(-1)), 'pantalla-final')
  // Una despedida guardada antes del encargo no tiene el dato: se abre, se dibuja y se vuelve a guardar como hoy.
  const old = newEpisode()
  delete old.cards[1].farewellLayout
  await mkdir(join(root, old.id), { recursive: true })
  await writeFile(join(root, old.id, 'episode.json'), JSON.stringify(old))
  const loaded = await store.load(old.id)
  assert.equal(loaded.cards[1].farewellLayout, undefined)
  assert.equal(farewellLayout(loaded.cards[1]), 'telon')
  await store.save(loaded)
  assert.equal(JSON.parse(await readFile(join(root, old.id, 'episode.json'), 'utf8')).cards[1].farewellLayout, undefined)
}))

test('the composition is saved and reopened, and an unknown value or one on another card is rejected', () => withStore(async (store) => {
  const episode = newEpisode()
  const [cover, farewell] = episode.cards
  for (const layout of ['telon', 'pantalla-final']) {
    await store.save({ ...episode, cards: [cover, { ...farewell, farewellLayout: layout }] })
    assert.equal(farewellLayout((await store.load(episode.id)).cards[1]), layout)
  }
  await assert.rejects(store.save({ ...episode, cards: [cover, { ...farewell, farewellLayout: 'youtube' }] }), /composición de la despedida/)
  await assert.rejects(store.save({ ...episode, cards: [cover, { ...farewell, farewellLayout: 7 }] }), /composición de la despedida/)
  await assert.rejects(store.save({ ...episode, cards: [{ ...cover, farewellLayout: 'telon' }, farewell] }), /composición de la despedida/)
  const quote = { id: crypto.randomUUID(), kind: 'quote', title: '', text: 'Una cita', farewellLayout: 'pantalla-final' }
  await assert.rejects(store.save({ ...episode, cards: [cover, quote, farewell] }), /composición de la despedida/)
}))

test('changing the composition drops the manual position and keeps the phrase, signature, icon and text size', () => {
  const card = {
    id: crypto.randomUUID(), kind: 'farewell', title: 'Gracias por acompañarme', text: 'Javier', farewellIcon: 'bell',
    textSize: 120, opacity: 64, farewellLayout: 'telon', layout: { x: 10, y: 80, width: 40, baseWidth: 40 },
  }
  const changed = withFarewellLayout(card, 'pantalla-final')
  assert.equal(changed.layout, undefined)
  assert.equal(Object.hasOwn(changed, 'layout'), false)
  const { layout: _manual, ...rest } = card
  assert.deepEqual(changed, { ...rest, farewellLayout: 'pantalla-final' })
  assert.equal(changed.title, card.title)
  assert.equal(changed.text, card.text)
  assert.equal(changed.farewellIcon, 'bell')
  assert.equal(changed.textSize, 120)
  // La tarjeta original no cambia: el editor decide cuándo reemplazarla.
  assert.deepEqual(card.layout, { x: 10, y: 80, width: 40, baseWidth: 40 })
  assert.equal(withFarewellLayout(changed, 'telon').farewellLayout, 'telon')
})

test('the marked spaces are not part of what OBS receives', async (t) => {
  const dist = fileURLToPath(new URL('../dist', import.meta.url))
  // Lo que carga la Fuente de navegador no importa el módulo de las marcas, y su estilo no está en card.css.
  for (const file of ['overlay.js', 'card.js', 'model.js']) {
    assert.doesNotMatch(await readFile(join(dist, file), 'utf8'), /end-screen-guides|endscreen-slot|markEndScreen/, file)
  }
  assert.doesNotMatch(await readFile(join(dist, 'ui', 'card.css'), 'utf8'), /endscreen-/)
  assert.match(await readFile(join(dist, 'editor.js'), 'utf8'), /from '\.\/end-screen-guides\.js'/)

  // La tarjeta que viaja a OBS es la del episodio, sin espacios ni etiquetas agregados.
  const root = await mkdtemp(join(tmpdir(), 'margen-'))
  const recording = new Recording(() => {}, () => {})
  const server = new OverlayServer(dist, recording, new EpisodeStore(join(root, 'episodes')))
  const url = await server.listen(0)
  t.after(async () => {
    recording.stop()
    server.close()
    await rm(root, { recursive: true, force: true })
  })
  const episode = newEpisode()
  recording.start(episode)
  recording.act('next')
  assert.deepEqual(recording.stage.card, episode.cards[1])
  assert.equal(recording.stage.card.farewellLayout, 'pantalla-final')
  // El servidor no entrega ni el módulo de las marcas ni el estilo del editor.
  for (const path of ['end-screen-guides.js', 'editor.js', 'ui/editor.css']) {
    assert.equal((await fetch(new URL(path, url))).status, 404, path)
  }
  assert.equal((await fetch(new URL('card.js', url))).status, 200)
})
