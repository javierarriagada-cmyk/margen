import assert from 'node:assert/strict'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { asignarVariantes } from '../dist/variants.js'
import { EpisodeStore, newEpisode } from '../dist/store.js'
import { cardOpacity, quoteVariant } from '../dist/model.js'

const variantes = (citas) => asignarVariantes(citas).map((asignada) => asignada.variante)

// Las 7 citas que Pegar guion saca de test/fixtures/guion-clipboard.html (ver script-import.test.mjs).
const guionDeLarralde = [
  { texto: 'Nubarrón tras nubarrón llovedoras de cinismo\nReliquias de un feudalismo ramificadas en leyes\nReyes que no quieren reyes pero que reinan lo mismo', repetida: false },
  { texto: 'Donde termina la idea porque la mesa es dolor\nDonde sucumbe la flor de juventud descreída\nAllí comienza mi vida de testigo trovador', repetida: false },
  { texto: 'allí comienza mi vida de testigo trovador', repetida: true },
  { texto: 'Donde morir es apenas un proceso inadvertido\nPor ley del haber nacido bicho viviente y mortal\nY la gloria es tan cabal como la ley del olvido', repetida: false },
  { texto: 'No choco por chocador aunque algún machucón tengo', repetida: false },
  { texto: 'De cuadrarse me prevengo, de no vivo descuidao\nPerro que lo han cascoteao al amague se hace el rengo', repetida: false },
  { texto: 'Si no hay pa\' comer no como si me enfermo no hago caso', repetida: false },
]
const corta = (texto) => ({ texto })
const dosVersos = (texto) => ({ texto: `${texto}, primer verso de la cita\n${texto}, segundo verso de la cita` })

test('the seven quotes of the clipboard sample alternate as the study proposes', () => {
  assert.deepEqual(variantes(guionDeLarralde), ['epigrafe', 'pagina', 'verso', 'pagina', 'verso', 'grafito', 'cierre'])
})

test('a single quote and two quotes get the opening and closing variants', () => {
  assert.deepEqual(variantes([corta('Una sola cita')]), ['epigrafe'])
  assert.deepEqual(variantes([corta('La primera'), corta('La última')]), ['epigrafe', 'cierre'])
  const larga = { texto: 'x'.repeat(200) }
  assert.deepEqual(variantes([larga, larga]), ['pagina', 'pagina'])
})

test('three Verso in a row are broken with Grafito', () => {
  assert.deepEqual(variantes([corta('Abre'), corta('Uno'), corta('Dos'), corta('Tres'), corta('Cierra')]),
    ['epigrafe', 'verso', 'grafito', 'verso', 'cierre'])
})

test('three equal variants in a row are broken, and the first and last are never touched', () => {
  assert.deepEqual(variantes([corta('Abre'), dosVersos('A'), dosVersos('B'), dosVersos('C'), corta('Cierra')]),
    ['epigrafe', 'grafito', 'grafito', 'pagina', 'cierre'])
  const largas = Array.from({ length: 4 }, (_, indice) => ({ texto: `Cita ${indice}\n2\n3\n4` }))
  assert.deepEqual(variantes([corta('Abre'), ...largas, corta('Cierra')]),
    ['epigrafe', 'pagina', 'pagina', 'grafito', 'pagina', 'cierre'])
})

test('an episode saved before the variants opens, validates and draws its quotes as Grafito', async () => {
  const root = await mkdtemp(join(tmpdir(), 'margen-'))
  try {
    const store = new EpisodeStore(root)
    const episode = newEpisode()
    const quote = { id: crypto.randomUUID(), kind: 'quote', title: 'Gabriela Mistral', text: 'Del nicho helado', opacity: 93 }
    episode.cards.splice(1, 0, quote, { id: crypto.randomUUID(), kind: 'quote', title: '', text: 'Sin opacidad propia' })
    await mkdir(join(root, episode.id), { recursive: true })
    await writeFile(join(root, episode.id, 'episode.json'), JSON.stringify(episode))
    const loaded = await store.load(episode.id)
    assert.deepEqual(loaded, episode)
    assert.equal(quoteVariant(loaded.cards[1]), 'grafito')
    assert.equal(cardOpacity(loaded.cards[1], loaded.appearance), 93)
    assert.equal(cardOpacity(loaded.cards[2], loaded.appearance), 72)
    assert.equal(cardOpacity({ ...loaded.cards[2], variant: 'pagina' }, loaded.appearance), 80)
    assert.equal(cardOpacity(loaded.cards[0], loaded.appearance), 78)
    await store.save({ ...loaded, cards: loaded.cards.map((card) => card.kind === 'quote' ? { ...card, variant: 'verso', textOpacity: 0 } : card) })
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test('validation rejects an unknown variant and a text opacity out of range', async () => {
  const root = await mkdtemp(join(tmpdir(), 'margen-'))
  try {
    const store = new EpisodeStore(root)
    const episode = newEpisode()
    const quote = { id: crypto.randomUUID(), kind: 'quote', title: '', text: 'Una cita' }
    const withCard = (card) => ({ ...episode, cards: [episode.cards[0], card, episode.cards[1]] })
    await assert.rejects(store.save(withCard({ ...quote, variant: 'otra' })), /variante/)
    await assert.rejects(store.save(withCard({ ...quote, textOpacity: 150 })), /opacidad de la letra/)
    await assert.rejects(store.save(withCard({ ...quote, textOpacity: 50.5 })), /opacidad de la letra/)
    await store.save(withCard({ ...quote, variant: 'cierre', textOpacity: 100 }))
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})
