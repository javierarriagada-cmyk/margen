// Maqueta de las variantes propuestas. No es código de Margen: sirve para ver y medir.
// Parámetros de la URL:
//   v=grafito|verso|pagina|epigrafe|cierre      fondo=clara|oscura      cita=corta|larga
//   fa=0..1  opacidad del fondo de la tarjeta    la=0..1  opacidad de la letra
//   marco=vineta|franja|margen                   autor=0 para ocultar la atribución
//   texto=…&de=…  una cita cualquiera (versos separados por salto de línea)
//   pieza=portada|imagen|video|despedida          (en vez de una cita)
//   efecto=entrada|salida|cambio|marca|foco      (congela las animaciones; captura.cjs mueve el tiempo con window.ir)
import { citas, params, ponerFondo, congelar } from './comun.js'

const curva = 'cubic-bezier(.22, 1, .36, 1)'      // asentamiento suave, la misma que usa Margen (settle)
const curvaSalida = 'cubic-bezier(.55, 0, .75, .2)'

const cuadro = document.querySelector('.cuadro')
const el = (tag, clase, padre, texto) => {
  const n = document.createElement(tag)
  if (clase) n.className = clase
  if (texto != null) n.textContent = texto
  padre?.append(n)
  return n
}

// ---------- construcción de una tarjeta de cita ----------
export function tarjeta(v, cita, opciones = {}) {
  const t = el('article', `t v-${v}`)
  const lineas = cita.texto.split('\n')
  if (v === 'cierre' && (lineas.length > 2 || cita.texto.length > 110)) t.classList.add('es-larga')
  if (v === 'verso') el('span', 't-halo', t)
  if (v === 'epigrafe') el('span', 't-velo', t)
  if (v === 'cierre') el('span', 't-banda', t)
  if (v === 'verso' || v === 'cierre') el('span', 't-regla', t)
  const autor = opciones.autor !== false && cita.autor ? cita.autor : ''
  if (v === 'epigrafe' && autor) el('span', 't-autor', t, autor)
  const texto = el('blockquote', 't-texto', t)
  lineas.forEach((linea, i) => {
    const verso = el('span', 't-verso', texto)
    // Comillas angulares de apertura y cierre, como en el resto de Margen.
    const contenido = (i === 0 ? '«' : '') + linea + (i === lineas.length - 1 ? '»' : '')
    for (const parte of contenido.split(/(\s+)/u)) {
      if (!parte.trim()) verso.append(parte)
      else el('span', 't-palabra', verso, parte)
    }
  })
  if (v !== 'epigrafe' && autor) el('span', 't-autor', t, autor)
  return t
}

// ---------- efectos propuestos (Web Animations, igual que src/card.ts) ----------
const anim = (n, frames, ms, extra = {}) => n?.animate(frames, { duration: ms, easing: curva, fill: 'both', ...extra })
const aparecer = { opacity: [0, 1] }

export function entrada(t) {
  const versos = [...t.querySelectorAll('.t-verso')]
  const palabras = [...t.querySelectorAll('.t-palabra')]
  // El retraso entre versos se acorta en estrofas largas para que la entrada no pase de ~2,6 s.
  const paso = Math.min(320, 1300 / Math.max(1, versos.length))
  if (t.classList.contains('v-grafito')) {
    anim(t, [{ clipPath: 'inset(-3cqw calc(100% - .25cqw) -3cqw -3cqw)' }, { clipPath: 'inset(-3cqw -3cqw -3cqw -3cqw)' }], 750, { delay: 250 })
    t.animate([{ transform: 'scaleY(0)' }, { transform: 'scaleY(1)' }], { duration: 500, easing: curva, fill: 'both', pseudoElement: '::before' })
    versos.forEach((n, i) => anim(n, { opacity: [0, 1], transform: ['translateY(.45cqw)', 'none'], filter: ['blur(5px)', 'blur(0)'] }, 900, { delay: 600 + i * paso }))
    anim(t.querySelector('.t-autor'), aparecer, 600, { delay: 600 + versos.length * paso + 150 })
  }
  if (t.classList.contains('v-verso')) { // desenfoque a foco
    anim(t.querySelector('.t-halo'), aparecer, 900)
    anim(t.querySelector('.t-regla'), { transform: ['scaleX(0)', 'scaleX(1)'] }, 700, { delay: 200 })
    anim(t.querySelector('.t-texto'), { opacity: [0, 1], filter: ['blur(14px)', 'blur(0)'], letterSpacing: ['.06em', '0em'] }, 1400, { delay: 250 })
    anim(t.querySelector('.t-autor'), aparecer, 600, { delay: 1300 })
  }
  if (t.classList.contains('v-pagina')) { // se apoya una hoja
    anim(t, { opacity: [0, 1], transform: ['translateY(1.2cqw) rotate(-.6deg)', 'none'] }, 900)
    versos.forEach((n, i) => anim(n, aparecer, 600, { delay: 450 + i * Math.min(160, 900 / versos.length) }))
    anim(t.querySelector('.t-autor'), aparecer, 600, { delay: 450 + versos.length * 160 + 100 })
  }
  if (t.classList.contains('v-epigrafe')) { // primero la fuente, después la cita
    anim(t.querySelector('.t-velo'), aparecer, 900)
    const autor = t.querySelector('.t-autor')
    anim(autor, { opacity: [0, 1], letterSpacing: ['.32em', '.14em'] }, 1000, { delay: 150 })
    if (autor) autor.animate([{ transform: 'scaleX(0)' }, { transform: 'scaleX(1)' }], { duration: 700, delay: 500, easing: curva, fill: 'both', pseudoElement: '::after' })
    versos.forEach((n, i) => anim(n, { opacity: [0, 1], transform: ['translateY(.3cqw)', 'none'] }, 850, { delay: 900 + i * paso }))
  }
  if (t.classList.contains('v-cierre')) { // palabra por palabra
    anim(t.querySelector('.t-banda'), { opacity: [0, 1], transform: ['translateX(-6cqw)', 'none'] }, 1000)
    anim(t.querySelector('.t-regla'), { transform: ['scaleY(0)', 'scaleY(1)'] }, 700, { delay: 300 })
    const ritmo = Math.min(90, 1400 / palabras.length)
    palabras.forEach((n, i) => anim(n, { opacity: [0, 1], transform: ['translateY(.15em)', 'none'], filter: ['blur(4px)', 'blur(0)'] }, 600, { delay: 500 + i * ritmo }))
    anim(t.querySelector('.t-autor'), aparecer, 600, { delay: 600 + palabras.length * ritmo + 200 })
  }
}

// Salida común a todas: más corta que la entrada, porque Javier ya pasó a otra cosa.
export function salida(t, demora = 0) {
  const versos = [...t.querySelectorAll('.t-verso, .t-autor')].reverse()
  versos.forEach((n, i) => anim(n, { opacity: [1, 0], filter: ['blur(0)', 'blur(4px)'], transform: ['none', 'translateY(-.25cqw)'] }, 450,
    { delay: demora + i * 60, easing: curvaSalida }))
  const fin = demora + versos.length * 60 + 250
  for (const capa of t.querySelectorAll('.t-halo, .t-velo, .t-banda, .t-regla')) anim(capa, { opacity: [1, 0] }, 600, { delay: fin, easing: curvaSalida })
  if (t.matches('.v-grafito, .v-pagina')) anim(t, [{ clipPath: 'inset(-3cqw -3cqw -3cqw -3cqw)' }, { clipPath: 'inset(-3cqw calc(100% - .25cqw) -3cqw -3cqw)' }], 650, { delay: fin, easing: curvaSalida })
}

// Envuelve la frase (desde la palabra `desde` hasta el final de la cita) en un span por verso,
// así el efecto sigue el renglón y no salta de línea en línea.
function envolver(t, desde, clase) {
  const frase = [...t.querySelectorAll('.t-palabra')].slice(desde)
  const porVerso = new Map()
  for (const p of frase) porVerso.set(p.parentElement, [...(porVerso.get(p.parentElement) ?? []), p])
  return [...porVerso.values()].map(grupo => {
    const caja = document.createElement('span')
    caja.className = clase
    grupo[0].before(caja)
    let n = caja.nextSibling
    while (n) { const sig = n.nextSibling; caja.append(n); if (n === grupo.at(-1)) break; n = sig }
    return caja
  })
}

// Resaltado propuesto: el marcatexto barre la frase y el resto de la cita se apaga un poco.
export function marcar(t, desde) {
  const resto = [...t.querySelectorAll('.t-palabra')].slice(0, desde)
  envolver(t, desde, 't-marca').forEach((m, i) => anim(m, { backgroundSize: ['0% .34em', '100% .34em'] }, 750, { delay: i * 300 }))
  for (const p of resto) anim(p, { opacity: [1, .5] }, 600)
}

// Ampliación propuesta: la frase crece dentro de la tarjeta (la tarjeta se reacomoda) y el resto se apaga y desenfoca.
export function enfocar(t, desde) {
  const resto = [...t.querySelectorAll('.t-palabra')].slice(0, desde)
  for (const p of resto) anim(p, { opacity: [1, .3], filter: ['blur(0)', 'blur(2.5px)'] }, 900)
  for (const f of envolver(t, desde, 't-foco')) anim(f, { fontSize: ['1em', '1.2em'] }, 1100, { delay: 150 })
}

// ---------- marcos ----------
export function marco(nombre, episodio = 'Reyes que no quieren reyes', segmento = 'II · La ley y el feudo', folio = '07') {
  const m = el('div', `m m-${nombre}`)
  if (nombre === 'vineta') { el('span', 'm-izq', m); el('span', 'm-filete', m); for (const c of 'abcd') el('span', `m-esq ${c}`, m) }
  if (nombre === 'franja') { el('span', 'm-banda', m); el('span', 'm-ep', m, episodio); el('span', 'm-seg', m, segmento) }
  if (nombre === 'margen') { el('span', 'm-tira', m); el('span', 'm-cornisa', m, `${episodio} · José Larralde`); el('span', 'm-folio', m, folio) }
  return m
}

// ---------- piezas que no son cita ----------
function portada() {
  const p = el('section', 'p-portada')
  el('span', 't-velo', p)
  el('div', 'p-sobre', p, 'Un videoensayo')
  el('span', 't-regla', p)
  const titulo = el('h1', 'p-titulo', p)
  for (const parte of 'Reyes que no quieren reyes pero que reinan lo mismo'.split(/(\s+)/u)) {
    if (!parte.trim()) titulo.append(parte); else el('span', 't-palabra', titulo, parte)
  }
  el('div', 'p-sub', p, 'José Larralde y la ley que heredó al feudo')
  return p
}
function entradaPortada(p) {
  anim(p.querySelector('.t-velo'), aparecer, 1400, { easing: 'ease-in-out' })
  anim(p.querySelector('.p-sobre'), { opacity: [0, 1], letterSpacing: ['.6em', '.3em'] }, 1400, { delay: 300 })
  anim(p.querySelector('.t-regla'), { transform: ['scaleX(0)', 'scaleX(1)'] }, 900, { delay: 600 })
  const palabras = [...p.querySelectorAll('.t-palabra')]
  palabras.forEach((n, i) => anim(n, { opacity: [0, 1], transform: ['translateY(.3em)', 'none'], filter: ['blur(10px)', 'blur(0)'] }, 1300, { delay: 900 + i * 110 }))
  anim(p.querySelector('.p-sub'), { opacity: [0, 1], letterSpacing: ['.12em', '0em'] }, 1500, { delay: 900 + palabras.length * 110 + 300 })
}
function imagen(esVideo) {
  const p = el('figure', 'p-imagen')
  p.style.margin = '0'
  const marcoFoto = el('div', 'p-foto', p)
  const img = el('img', '', marcoFoto)
  img.src = new URL('../fondos/imagen-prueba.png', import.meta.url).href
  const pie = el('figcaption', 'p-pie', p)
  el('em', '', pie, esVideo ? 'Fragmento de entrevista' : 'La pampa')
  el('span', '', pie, esVideo ? '▸ 0:00 / 0:42' : 'Fotografía de archivo')
  return p
}
function entradaImagen(p) {
  anim(p, { opacity: [0, 1], transform: ['translateY(1cqw)', 'none'] }, 900)
  const img = p.querySelector('img')
  // Revelado: la foto aparece sobreexpuesta y se asienta, como una copia en el revelador.
  anim(img, { filter: ['brightness(1.9) contrast(.6) saturate(.4)', 'brightness(1) contrast(1) saturate(1)'] }, 1700, { delay: 300 })
  anim(img, { transform: ['scale(1.07)', 'scale(1)'] }, 9000, { delay: 300, easing: 'linear' })
  anim(p.querySelector('.p-pie'), aparecer, 700, { delay: 1300 })
}
function despedida() {
  const p = el('section', 'p-despedida')
  el('span', 't-velo', p)
  el('span', 't-regla', p)
  const g = el('p', 'p-gracias', p)
  for (const parte of 'Gracias por acompañarme'.split(/(\s+)/u)) { if (!parte.trim()) g.append(parte); else el('span', 't-palabra', g, parte) }
  el('div', 'p-firma', p, 'Hasta el próximo episodio')
  return p
}
function entradaDespedida(p) {
  anim(p.querySelector('.t-velo'), aparecer, 1200, { easing: 'ease-in-out' })
  anim(p.querySelector('.t-regla'), { transform: ['scaleX(0)', 'scaleX(1)'] }, 800, { delay: 300 })
  p.querySelectorAll('.t-palabra').forEach((n, i) => anim(n, { opacity: [0, 1], filter: ['blur(8px)', 'blur(0)'] }, 1200, { delay: 500 + i * 160 }))
  anim(p.querySelector('.p-firma'), { opacity: [0, 1], letterSpacing: ['.45em', '.26em'] }, 1400, { delay: 1300 })
  // A los 2,8 s todo se va solo, más despacio que una cita: es el final del video.
  for (const capa of p.querySelectorAll('.p-gracias, .p-firma, .t-regla')) anim(capa, { opacity: [1, 0] }, 1400, { delay: 3400, easing: 'ease-in-out' })
  anim(p.querySelector('.t-velo'), { opacity: [1, 0] }, 1800, { delay: 3800, easing: 'ease-in-out', composite: 'replace' })
}

// ---------- armado de la maqueta según la URL ----------
const v = params.get('v') ?? 'grafito'
// texto= permite probar cualquier cita (la usa secuencia.html); de= es la atribución.
const cita = params.has('texto') ? { texto: params.get('texto'), autor: params.get('de') ?? '' } : citas[params.get('cita') ?? 'corta']
const efecto = params.get('efecto') ?? ''
const pieza = params.get('pieza')
await ponerFondo(params.get('fondo') ?? 'oscura')
if (params.has('fa')) cuadro.style.setProperty('--fondo-alpha', params.get('fa'))
if (params.has('la')) cuadro.style.setProperty('--letra-alpha', params.get('la'))
if (params.get('letra') === 'tinta') cuadro.classList.add('letra-tinta')
else if (Number(params.get('fa') ?? 1) < .4) cuadro.classList.add('con-halo')
const nombreMarco = params.get('marco')
let m = null
if (nombreMarco) { m = marco(nombreMarco); cuadro.append(m) }
// Las fuentes se cargan recién cuando algo las usa; se piden todas antes de capturar
// para que ninguna captura salga con el texto todavía invisible.
await Promise.all(['italic 400 20px Lora', '400 20px Lora', 'italic 500 20px Lora', 'italic 500 20px "Cormorant Garamond"',
  'italic 600 20px "Cormorant Garamond"', '500 20px "Cormorant Garamond"', '400 20px Inter', '500 20px Inter', '600 20px Inter']
  .map(f => document.fonts.load(f, 'áé«»')))
await document.fonts.ready

if (pieza === 'portada') { const p = portada(); cuadro.append(p); if (efecto) entradaPortada(p) }
else if (pieza === 'imagen' || pieza === 'video') {
  const p = imagen(pieza === 'video'); cuadro.append(p)
  await p.querySelector('img').decode().catch(() => {})
  if (efecto) entradaImagen(p)
} else if (pieza === 'despedida') { const p = despedida(); cuadro.append(p); if (efecto) entradaDespedida(p) }
else {
  const t = tarjeta(v, cita, { autor: params.get('autor') !== '0' })
  cuadro.append(t)
  if (m?.classList.contains('m-vineta')) m.classList.add('con-cita')
  // Frase marcada: desde «aunque» en el verso corto; el último verso entero en la estrofa.
  const palabras = [...t.querySelectorAll('.t-palabra')]
  const desde = cita === citas.corta ? palabras.findIndex(p => p.textContent === 'aunque')
    : palabras.indexOf(t.querySelector('.t-verso:last-of-type .t-palabra'))
  if (efecto === 'entrada') entrada(t)
  if (efecto === 'salida') salida(t, 300)
  if (efecto === 'cambio') {
    // Cambio entre dos citas de variantes distintas: la que sale termina antes de que la nueva se arme del todo.
    salida(t)
    const otra = tarjeta(params.get('v2') ?? 'pagina', citas[params.get('cita') === 'larga' ? 'corta' : 'larga'])
    cuadro.append(otra)
    entrada(otra)
    for (const a of otra.getAnimations({ subtree: true })) a.effect.updateTiming({ delay: (a.effect.getTiming().delay ?? 0) + 700 })
  }
  if (efecto === 'marca') marcar(t, desde)
  if (efecto === 'foco') enfocar(t, desde)
}
if (efecto) congelar()
window.listo = true
