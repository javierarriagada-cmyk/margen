import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { buildScript } from '../dist/script-import.js'
import { esRojo, scriptFragments } from '../dist/script-html.js'
import { asignarVariantes } from '../dist/variants.js'

// Atajos para armar a mano lo que entregaría el recorrido del HTML.
const negro = (texto, finDeParrafo = true) => ({ texto, rojo: false, titulo: false, finDeParrafo })
const rojo = (texto, finDeParrafo = true) => ({ texto, rojo: true, titulo: false, finDeParrafo })
const titulo = (texto) => ({ texto, rojo: false, titulo: true, finDeParrafo: true })
const textos = (guion) => guion.citas.map((cita) => cita.texto)

test('the first Título 1 text becomes the cover title', () => {
  const guion = buildScript([titulo('Reyes que no quieren reyes'), titulo('Otro título'), rojo('«Una cita»')])
  assert.equal(guion.titulo, 'Reyes que no quieren reyes')
  assert.deepEqual(textos(guion), ['Una cita'])
  assert.deepEqual(guion.avisos, [])
})

test('a script without a title keeps an empty cover and says so', () => {
  const guion = buildScript([rojo('«Una cita»')])
  assert.equal(guion.titulo, '')
  assert.equal(guion.avisos.length, 1)
  assert.match(guion.avisos[0], /título/)
})

test('a simple red quote loses its edge quotes and the period stuck outside', () => {
  const guion = buildScript([titulo('T'), rojo('«No choco por chocador aunque algún machucón tengo».')])
  assert.deepEqual(guion.citas, [{ texto: 'No choco por chocador aunque algún machucón tengo', repetida: false }])
  assert.deepEqual(textos(buildScript([rojo('“Primero la comida, después la moral.”')])), ['Primero la comida, después la moral.'])
  assert.deepEqual(textos(buildScript([rojo('"Comillas rectas"')])), ['Comillas rectas'])
})

test('red pieces in the same paragraph form one quote, and slashes become line breaks', () => {
  const guion = buildScript([
    titulo('T'),
    rojo('«De cuadrarse me prevengo, de no vivo descuidao / Perro que lo han cascoteao a', false),
    rojo('l', false),
    rojo(' amague se hace el rengo»'),
  ])
  assert.deepEqual(textos(guion), ['De cuadrarse me prevengo, de no vivo descuidao\nPerro que lo han cascoteao al amague se hace el rengo'])
})

test('a quote split across two red paragraphs is joined, even with black text between them', () => {
  const guion = buildScript([
    titulo('T'),
    rojo('«Donde morir es apenas un proceso inadvertido / Por ley del haber nacido bicho viviente y mortal”'),
    negro('Morir, allí, es apenas un proceso inadvertido.'),
    rojo('Y la gloria es tan cabal como la ley del olvido»'),
  ])
  assert.deepEqual(textos(guion), [
    'Donde morir es apenas un proceso inadvertido\nPor ley del haber nacido bicho viviente y mortal\nY la gloria es tan cabal como la ley del olvido',
  ])
  assert.deepEqual(guion.avisos, [])
})

test('a quote that opens and never closes stays alone with a warning', () => {
  const guion = buildScript([titulo('T'), rojo('«Abre y no cierra'), rojo('«Otra cita completa»')])
  assert.deepEqual(textos(guion), ['Abre y no cierra', 'Otra cita completa'])
  assert.equal(guion.avisos.length, 1)
  assert.match(guion.avisos[0], /cita 1/)
})

test('a stray red quote mark or period is dropped, never silently', () => {
  const guion = buildScript([titulo('T'), rojo('«Una cita»'), negro('Comentario.'), rojo('».'), rojo(' ” ')])
  assert.deepEqual(textos(guion), ['Una cita'])
  assert.equal(guion.avisos.length, 2)
  for (const aviso of guion.avisos) assert.match(aviso, /descartó/)
})

test('a quote contained in the previous one is marked as repeated, not dropped', () => {
  const guion = buildScript([
    titulo('T'),
    rojo('«Donde termina la idea porque la mesa es dolor / Allí comienza mi vida de testigo trovador»'),
    negro('Comentario.'),
    rojo('«allí comienza mi vida de testigo trovador».'),
    rojo('«Una cita distinta»'),
  ])
  assert.deepEqual(guion.citas.map((cita) => cita.repetida), [false, true, false])
  assert.equal(guion.citas[1].texto, 'allí comienza mi vida de testigo trovador')
})

test('black text never reaches a card', () => {
  const guion = buildScript([
    titulo('T'),
    negro('Lo que se lee en cámara. ', false),
    rojo('«Verso»', false),
    negro(' y más comentario. Gracias.'),
    negro('Gracias.'),
  ])
  assert.deepEqual(textos(guion), ['Verso'])
})

test('a black space between red pieces does not split the quote', () => {
  const guion = buildScript([titulo('T'), rojo('«Si no hay pa\' comer', false), negro(' ', false), rojo('no como»')])
  assert.deepEqual(textos(guion), ['Si no hay pa\' comer no como'])
})

test('a script without red text yields no quotes', () => {
  const guion = buildScript([titulo('T'), negro('Solo comentario.'), negro('Gracias.')])
  assert.deepEqual(guion.citas, [])
  assert.equal(guion.titulo, 'T')
})

test('red is read with tolerance for nearby shades', () => {
  for (const color of ['#ff0000', '#F00', 'rgb(230, 40, 20)', 'rgba(255,0,0,1)', 'red', '#c8500a']) assert.equal(esRojo(color), true, color)
  for (const color of ['#000000', '#c55a11', 'rgb(199, 0, 0)', 'transparent', 'inherit']) assert.equal(esRojo(color), false, color)
})

// Esta prueba necesita un DOMParser real. Node no trae uno y el proyecto no suma dependencias,
// así que se omite cuando falta; corre donde exista DOMParser (por ejemplo, en Electron).
test('the real Google Docs clipboard sample becomes the expected episode', { skip: typeof DOMParser === 'undefined' && 'Node no trae DOMParser' }, async () => {
  const html = await readFile(new URL('./fixtures/guion-clipboard.html', import.meta.url), 'utf8')
  const guion = buildScript(scriptFragments(html, new DOMParser()))
  assert.equal(guion.titulo, 'Reyes que no quieren reyes pero que reinan lo mismo')
  assert.deepEqual(guion.citas, [
    { texto: 'Nubarrón tras nubarrón llovedoras de cinismo\nReliquias de un feudalismo ramificadas en leyes\nReyes que no quieren reyes pero que reinan lo mismo', repetida: false },
    { texto: 'Donde termina la idea porque la mesa es dolor\nDonde sucumbe la flor de juventud descreída\nAllí comienza mi vida de testigo trovador', repetida: false },
    { texto: 'allí comienza mi vida de testigo trovador', repetida: true },
    { texto: 'Donde morir es apenas un proceso inadvertido\nPor ley del haber nacido bicho viviente y mortal\nY la gloria es tan cabal como la ley del olvido', repetida: false },
    { texto: 'No choco por chocador aunque algún machucón tengo', repetida: false },
    { texto: 'De cuadrarse me prevengo, de no vivo descuidao\nPerro que lo han cascoteao al amague se hace el rengo', repetida: false },
    { texto: 'Si no hay pa\' comer no como si me enfermo no hago caso', repetida: false },
  ])
  for (const cita of guion.citas) assert.doesNotMatch(cita.texto, /Gracias|Larralde|Brecht/)
  assert.deepEqual(asignarVariantes(guion.citas).map((asignada) => asignada.variante),
    ['epigrafe', 'pagina', 'verso', 'pagina', 'verso', 'grafito', 'cierre'])
  assert.deepEqual(guion.avisos, [])
})
