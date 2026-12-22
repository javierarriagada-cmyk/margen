import { cardOpacity, entranceEffect, farewellIcon, farewellLayout, kinds, quoteVariant, quoteWidth, standardWidth, validHighlight } from './model.js'
import type { Appearance, Card, CardLayout, FarewellIcon, QuoteHighlight } from './model.js'

export type CardView = {
  node: HTMLElement; image: HTMLImageElement | null; video: HTMLVideoElement | null; speaker: HTMLButtonElement | null;
  progress: HTMLProgressElement | null; time: HTMLElement | null;
}
const transition = { duration: 1600, easing: 'ease-in-out', fill: 'both' } as const
const settle = 'cubic-bezier(.22, 1, .36, 1)'
// Citas: tiempos de estudios/diseno-tarjetas/maquetas/variantes.js.
const settleOut = 'cubic-bezier(.55, 0, .75, .2)'
const entranceLimit = 2800
const variantOverlap = 700
const appear = { opacity: [0, 1] }
const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches

// Tiempo en que la curva settle llega a cierto avance (0 a 1). Sirve para repartir un barrido entre varios tramos.
function settleTime(progress: number) {
  const bezier = (a: number, b: number, t: number) => 3 * a * t * (1 - t) ** 2 + 3 * b * t * t * (1 - t) + t ** 3
  let low = 0
  let high = 1
  for (let step = 0; step < 30; step++) {
    const middle = (low + high) / 2
    if (bezier(1, 1, middle) < progress) low = middle
    else high = middle
  }
  return bezier(.22, .36, (low + high) / 2)
}

function part<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, parent?: Node, text?: string) {
  const node = document.createElement(tag)
  node.className = className
  if (text !== undefined) node.textContent = text
  parent?.appendChild(node)
  return node
}

// Una pieza de la entrada. Nada termina después de los 2,8 s: si una estrofa larga empujaría la
// atribución o el reproductor más allá, esa pieza empieza antes.
function enter(node: Element | null | undefined, frames: PropertyIndexedKeyframes | Keyframe[], duration: number, delay: number, offset: number,
  fill: FillMode = 'both') {
  if (!node) return
  const start = Math.max(0, Math.min(delay, entranceLimit - duration))
  node.animate(frames, { duration, delay: start + offset, easing: settle, fill })
}

function enterQuote(node: HTMLElement, offset = 0) {
  const lines = [...node.querySelectorAll('.quote-line')]
  const author = node.querySelector('.card-detail')
  const audio = node.querySelector('.card-audio')
  const step = Math.min(320, 1300 / Math.max(1, lines.length))
  const variant = node.dataset.variant
  if (variant === 'grafito') {
    enter(node, [{ clipPath: 'inset(-3cqw calc(100% - .25cqw) -3cqw -3cqw)' }, { clipPath: 'inset(-3cqw)' }], 750, 250, offset)
    enter(node.querySelector('.q-filete'), { transform: ['scaleY(0)', 'scaleY(1)'] }, 500, 0, offset)
    lines.forEach((line, index) => enter(line, { opacity: [0, 1], transform: ['translateY(.45cqw)', 'none'], filter: ['blur(5px)', 'blur(0)'] },
      900, 600 + index * step, offset))
    const after = 600 + lines.length * step + 150
    enter(author, appear, 600, after, offset)
    enter(audio, appear, 600, after + (author ? 250 : 0), offset)
  }
  if (variant === 'verso') { // de desenfoque a foco
    enter(node.querySelector('.q-halo'), appear, 900, 0, offset)
    enter(node.querySelector('.q-regla'), { transform: ['scaleX(0)', 'scaleX(1)'] }, 700, 200, offset)
    enter(node.querySelector('.card-title'), { opacity: [0, 1], filter: ['blur(14px)', 'blur(0)'], letterSpacing: ['.06em', '0em'] }, 1400, 250, offset)
    enter(author, appear, 600, 1300, offset)
    enter(audio, appear, 600, author ? 1550 : 1300, offset)
  }
  if (variant === 'pagina') { // se apoya una hoja
    enter(node, { opacity: [0, 1], transform: ['translateY(1.2cqw) rotate(-.6deg)', 'none'] }, 900, 0, offset)
    lines.forEach((line, index) => enter(line, appear, 600, 450 + index * Math.min(160, 900 / lines.length), offset))
    const after = 450 + lines.length * 160 + 100
    enter(author, appear, 600, after, offset)
    enter(audio, appear, 600, after + (author ? 250 : 0), offset)
  }
  if (variant === 'epigrafe') { // primero la fuente, después la cita
    enter(node.querySelector('.q-velo'), appear, 900, 0, offset)
    enter(author, { opacity: [0, 1], letterSpacing: ['.32em', '.14em'] }, 1000, 150, offset)
    enter(node.querySelector('.q-filete-autor'), { transform: ['scaleX(0)', 'scaleX(1)'] }, 700, 500, offset)
    lines.forEach((line, index) => enter(line, { opacity: [0, 1], transform: ['translateY(.3cqw)', 'none'] }, 850, 900 + index * step, offset))
    enter(audio, appear, 600, 900 + lines.length * step + 150, offset)
  }
  if (variant === 'cierre') { // palabra por palabra
    const words = [...node.querySelectorAll('.quote-word')]
    const pace = Math.min(90, 1400 / Math.max(1, words.length))
    enter(node.querySelector('.q-banda'), { opacity: [0, 1], transform: ['translateX(-6cqw)', 'none'] }, 1000, 0, offset)
    enter(node.querySelector('.q-regla'), { transform: ['scaleY(0)', 'scaleY(1)'] }, 700, 300, offset)
    // Al terminar, cada palabra vuelve a su estilo (que es el mismo): así el marcatexto puede apagar el resto.
    words.forEach((word, index) => enter(word, { opacity: [0, 1], transform: ['translateY(.15em)', 'none'], filter: ['blur(4px)', 'blur(0)'] },
      600, 500 + index * pace, offset, 'backwards'))
    const after = 600 + words.length * pace + 200
    enter(author, appear, 600, after, offset)
    enter(audio, appear, 600, after + (author ? 250 : 0), offset)
  }
}

// Salida común a las cinco citas y a la despedida: renglones (o palabras del título) en orden inverso y después
// el fondo. Devuelve cuánto dura.
function exitQuote(node: HTMLElement) {
  node.querySelector('.quote-transition-frame')?.getAnimations().forEach(animation => animation.finish())
  const parts = [...node.querySelectorAll<HTMLElement>('.quote-line, .quote-focus, .telon-word, .card-detail, .card-audio')].reverse()
  const step = Math.min(60, 900 / Math.max(1, parts.length))
  const timing = { duration: 450, easing: settleOut, fill: 'both' } as const
  parts.forEach((piece, index) => {
    const opacity = getComputedStyle(piece).opacity
    piece.animate({ opacity: [opacity, '0'], filter: ['blur(0)', 'blur(4px)'], transform: ['none', 'translateY(-.25cqw)'] },
      { ...timing, delay: index * step })
  })
  const end = parts.length * step + 250
  const decor = [...node.querySelectorAll('.q-decor:not(.q-filete), .q-regla, .q-filete-autor, .telon-regla')]
  const velo = node.parentElement?.querySelector(':scope > .stage-velo')
  if (velo) decor.push(velo)
  for (const layer of decor) {
    layer.animate(appear, { ...timing, duration: 600, delay: end, direction: 'reverse' })
  }
  if (node.matches('.q-grafito, .q-pagina')) {
    node.animate([{ clipPath: 'inset(-3cqw)' }, { clipPath: 'inset(-3cqw calc(100% - .25cqw) -3cqw -3cqw)' }], { ...timing, duration: 650, delay: end })
    return end + 650
  }
  return end + 600
}

// Versos (cada salto de línea es un verso) y palabras de la cita, con comillas angulares y la frase
// resaltada partida en tramos que guardan su posición dentro de la frase (data-offset).
function quoteLines(text: string, range: QuoteHighlight | null) {
  const fragment = document.createDocumentFragment()
  const last = text.trimEnd().length
  let opened = false
  let offset = 0
  for (const verse of text.split('\n')) {
    const line = part('span', 'quote-line', fragment)
    for (const token of verse.matchAll(/\s+|\S+/gu)) {
      const start = offset + token.index!
      const word = !!token[0].trim()
      const target = word ? part('span', 'quote-word', line) : line
      if (word && !opened) { target.append('«'); opened = true }
      const from = range ? Math.min(token[0].length, Math.max(0, range.start - start)) : token[0].length
      const to = range ? Math.min(token[0].length, Math.max(0, range.end - start)) : token[0].length
      if (from) target.append(token[0].slice(0, from))
      if (to > from) {
        const piece = part('span', 'quote-highlight', target, token[0].slice(from, to))
        piece.dataset.offset = String(start + from - range!.start)
      }
      if (to < token[0].length) target.append(token[0].slice(Math.max(from, to)))
      if (word && start + token[0].length === last) target.append('»')
    }
    // Lo que queda fuera de la frase (el marcatexto lo apaga a la mitad).
    if (range) for (const word of line.querySelectorAll('.quote-word')) if (!word.querySelector('.quote-highlight')) word.classList.add('quote-resto')
    if (!line.childNodes.length) line.append('\u00a0')
    offset += verse.length + 1
  }
  return fragment
}

function buildQuote(node: HTMLElement, card: Card, appearance: Appearance) {
  const variant = quoteVariant(card)
  node.dataset.variant = variant
  node.classList.add(`q-${variant}`)
  const background = cardOpacity(card, appearance) / 100
  node.style.setProperty('--fondo-alpha', String(background))
  node.style.setProperty('--letra-alpha', String((card.textOpacity ?? 100) / 100))
  node.classList.toggle('con-halo', background < .4)
  node.style.setProperty('--card-width', `${quoteWidth(variant, appearance.size)}cqw`)
  if (variant === 'cierre' && (card.text.split('\n').length > 2 || card.text.length > 110)) node.classList.add('es-larga')
  const decor = { grafito: 'q-filete', verso: 'q-halo', pagina: '', epigrafe: 'q-velo', cierre: 'q-banda' }[variant]
  if (decor) part('span', `q-decor ${decor}`, node).setAttribute('aria-hidden', 'true')
  const body = part('div', 'quote-body card-fit', node)
  if (variant === 'verso' || variant === 'cierre') part('span', 'q-regla', body).setAttribute('aria-hidden', 'true')
  const author = card.title.trim() ? part('p', 'card-detail', undefined, card.title) : null
  if (author && variant === 'epigrafe') {
    body.append(author)
    part('span', 'q-filete-autor', body).setAttribute('aria-hidden', 'true')
  }
  if (card.text) {
    const title = part('blockquote', 'card-title', body)
    const range = validHighlight(card.text, card.highlight) ? card.highlight : null
    if (range && card.highlightMode === 'expand') {
      title.classList.add('quote-reading')
      const context = part('span', 'quote-context', title)
      context.append(quoteLines(card.text, range))
      const focus = part('span', 'quote-focus', title)
      focus.setAttribute('aria-hidden', 'true')
      for (const match of card.text.slice(range.start, range.end).matchAll(/\s+|\S+/gu)) {
        if (!match[0].trim()) { focus.append(match[0]); continue }
        part('span', 'focus-word', focus, match[0]).dataset.offset = String(match.index)
      }
    } else {
      title.append(quoteLines(card.text, range))
      if (range && card.highlightMode === 'marker') node.classList.add('quote-marker')
    }
  }
  if (author && variant !== 'epigrafe') body.append(author)
  return body
}

// Cambio entre dos citas de la misma variante. Con panel (Grafito, Página) el panel compartido se estira de una
// a otra; sin panel (Verso, Epígrafe, Cierre) el fondo se funde. En las dos, los versos nuevos entran uno por uno.
function changeQuote(previous: HTMLElement, layer: HTMLElement) {
  const oldCard = previous.querySelector<HTMLElement>('.card--quote')!
  const newCard = layer.querySelector<HTMLElement>('.card--quote')!
  const panel = newCard.matches('.q-grafito, .q-pagina')
  previous.classList.add('stage-layer--outgoing')
  previous.inert = true
  const oldBody = oldCard.querySelector<HTMLElement>('.quote-body')
  oldBody?.animate([{ opacity: getComputedStyle(oldBody).opacity }, { opacity: 0 }], { ...transition, duration: 650 })
  const lines = [...newCard.querySelectorAll('.quote-line')]
  const step = Math.min(320, 1300 / Math.max(1, lines.length))
  const rise = [{ opacity: 0, transform: 'translateY(.25cqw)' }, { opacity: 1, transform: 'none' }]
  lines.forEach((line, index) => line.animate(rise, { ...transition, easing: settle, duration: 900, delay: 760 + index * step }))
  const epigraph = newCard.matches('.q-epigrafe')
  const after = Math.min(760 + lines.length * step + 150, entranceLimit - 900)
  const author = newCard.querySelector('.card-detail')
  const timed: [Element | null, number][] = [...newCard.querySelectorAll('.q-regla, .q-filete-autor')].map(piece => [piece, 760])
  timed.push([author, epigraph ? 760 : after], [newCard.querySelector('.card-audio'), after + (author && !epigraph ? 250 : 0)])
  for (const [piece, delay] of timed) piece?.animate(rise, { ...transition, easing: settle, duration: 900, delay: Math.min(delay, entranceLimit - 900) })
  if (!panel) {
    oldCard.querySelector('.q-decor')?.animate([{ opacity: 1 }, { opacity: 0 }], { ...transition, duration: 1000 })
    newCard.querySelector('.q-decor')?.animate([{ opacity: 0 }, { opacity: 1 }], { ...transition, duration: 1000 })
    setTimeout(() => previous.remove(), 1100)
    return
  }
  const priorFrame = previous.querySelector<HTMLElement>('.quote-transition-frame')
  const from = (priorFrame ?? oldCard).getBoundingClientRect()
  const fromColor = getComputedStyle(priorFrame ?? oldCard).backgroundColor
  priorFrame?.getAnimations().forEach(animation => animation.cancel())
  priorFrame?.remove()
  const to = newCard.getBoundingClientRect()
  const origin = layer.getBoundingClientRect()
  const frame = document.createElement('div')
  frame.className = 'quote-transition-frame'
  frame.setAttribute('aria-hidden', 'true')
  const paint = getComputedStyle(newCard)
  frame.style.backgroundColor = paint.backgroundColor
  frame.style.backgroundImage = paint.backgroundImage
  frame.style.borderRadius = paint.borderRadius
  frame.style.boxShadow = paint.boxShadow
  const filete = newCard.querySelector<HTMLElement>('.q-filete')
  if (filete) frame.style.borderLeft = `${filete.offsetWidth}px solid ${getComputedStyle(filete).backgroundColor}`
  layer.prepend(frame)
  layer.style.isolation = 'isolate'
  for (const card of [oldCard, newCard]) card.classList.add('quote-transition-content')
  // El panel compartido queda detrás de las dos letras.
  layer.after(previous)
  const geometry = (rect: DOMRect) => ({ left: (rect.left - origin.left) + 'px', top: (rect.top - origin.top) + 'px',
    width: rect.width + 'px', height: rect.height + 'px' })
  frame.animate([{ ...geometry(from), backgroundColor: fromColor }, { ...geometry(to), backgroundColor: frame.style.backgroundColor }],
    { ...transition, duration: 1550 }).onfinish = () => {
    frame.remove()
    newCard.classList.remove('quote-transition-content')
    previous.remove()
  }
}

function swapLayer(container: HTMLElement, layer: HTMLElement | null, animated: boolean, ownEntrance = false) {
  if (!animated || reducedMotion()) {
    if (layer) container.replaceChildren(layer)
    else container.replaceChildren()
    return false
  }
  const previous = container.querySelector<HTMLElement>('.stage-layer:not(.stage-layer--outgoing)')
  if (!previous && !layer) return true
  for (const old of container.querySelectorAll('.stage-layer--outgoing')) old.remove()
  const oldQuote = previous?.querySelector<HTMLElement>(':scope > .card--quote, :scope > .card--farewell') ?? null
  const newQuote = layer?.querySelector<HTMLElement>(':scope > .card--quote') ?? null
  if (previous && layer && oldQuote && newQuote && oldQuote.dataset.variant && oldQuote.dataset.variant === newQuote.dataset.variant) {
    container.append(layer)
    changeQuote(previous, layer)
    return true
  }
  if (previous && oldQuote) {
    // Una cita, o la despedida, sale con la salida común de las variantes.
    previous.classList.add('stage-layer--outgoing')
    previous.inert = true
    const duration = exitQuote(oldQuote)
    setTimeout(() => previous.remove(), duration + 50)
  } else if (previous) {
    const opacity = Number(getComputedStyle(previous).opacity)
    for (const part of previous.querySelectorAll('.cover-editorial .card-detail, .cover-editorial .cover-word, .cover-editorial .cover-rule')) {
      const style = getComputedStyle(part)
      const start = { opacity: style.opacity, transform: style.transform }
      const isRule = part.classList.contains('cover-rule')
      part.animate([start, { opacity: 0, transform: isRule ? 'scaleX(.15)' : 'translateY(-.12em)' }],
        { ...transition, duration: isRule ? 1350 : 1000 })
    }
    previous.classList.add('stage-layer--outgoing')
    previous.inert = true
    for (const animation of previous.getAnimations()) animation.cancel()
    previous.animate([{ opacity }, { opacity: 0 }], transition).onfinish = () => previous.remove()
  }
  if (layer) {
    container.append(layer)
    // Cada variante de cita trae su entrada; entre una tarjeta y la cita nueva hay 700 ms de solapamiento.
    if (newQuote) enterQuote(newQuote, previous ? variantOverlap : 0)
    else if (!ownEntrance) layer.animate([{ opacity: 0 }, { opacity: 1 }], transition)
  }
  return true
}

export function clearCard(container: HTMLElement, animated = true) {
  swapLayer(container, null, animated)
}

export function setCardVisibility(container: HTMLElement, visible: boolean, animated = true) {
  const opacity = visible ? '1' : '0'
  container.inert = !visible
  if (container.style.opacity === opacity) return
  const previous = getComputedStyle(container).opacity
  for (const animation of container.getAnimations()) animation.cancel()
  container.style.opacity = opacity
  if (animated && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    container.animate([{ opacity: previous }, { opacity }], transition)
  }
}

export function setSpeakerPlaying(button: HTMLButtonElement, playing: boolean, video = false) {
  const label = `${playing ? 'Pausar' : 'Reproducir'} ${video ? 'video' : 'extracto'}`
  button.setAttribute('aria-label', label)
  button.setAttribute('aria-pressed', String(playing))
  button.title = label
}

// Marcatexto: una barra ocre barre la frase renglón por renglón (750 ms por renglón, 300 ms entre renglones) y el
// resto de la cita baja a la mitad. Todas las piezas duran lo mismo (endDelay), así que al quitarlo a medio camino
// basta con darlas vuelta juntas: se deshace con la misma curva, al revés.
function sweepMarker(node: HTMLElement, shown: boolean) {
  const running = [...node.querySelectorAll<HTMLElement>('.quote-highlight, .quote-resto')].flatMap(piece => piece.getAnimations())
    .filter(animation => animation.playState === 'running')
  if (running.length) {
    for (const animation of running) animation.reverse()
    return
  }
  const pieces = [...node.querySelectorAll<HTMLElement>('.quote-highlight')]
    .map(piece => ({ piece, rect: piece.getBoundingClientRect() })).filter(({ rect }) => rect.width > 0)
  const lines: (typeof pieces)[] = []
  for (const entry of pieces.sort((a, b) => a.rect.top - b.rect.top || a.rect.left - b.rect.left)) {
    const line = lines.find(group => Math.abs(group[0].rect.top - entry.rect.top) < entry.rect.height / 2)
    if (line) line.push(entry)
    else lines.push([entry])
  }
  const sweep = 750
  const total = Math.max(600, (lines.length - 1) * 300 + sweep)
  const timings: [HTMLElement, PropertyIndexedKeyframes, number, number][] = []
  lines.forEach((line, index) => {
    const left = Math.min(...line.map(({ rect }) => rect.left))
    const width = Math.max(...line.map(({ rect }) => rect.right)) - left
    for (const { piece, rect } of line) {
      const start = settleTime((rect.left - left) / width) * sweep
      const end = settleTime((rect.right - left) / width) * sweep
      timings.push([piece, { backgroundSize: ['0% .34em', '100% .34em'] }, index * 300 + start, Math.max(1, end - start)])
    }
  })
  for (const word of node.querySelectorAll<HTMLElement>('.quote-resto')) timings.push([word, { opacity: [1, .5] }, 0, 600])
  for (const [piece, frames, delay, duration] of timings) {
    const animation = piece.animate(frames, { delay, duration, endDelay: total - delay - duration, easing: 'linear', fill: 'both' })
    if (!shown) animation.reverse()
    animation.onfinish = () => animation.cancel()
  }
}

export function setQuoteHighlight(view: CardView, shown: boolean) {
  if (view.node.classList.contains('card--highlighted') === shown) return
  if (view.node.classList.contains('quote-marker')) {
    if (!reducedMotion()) sweepMarker(view.node, shown)
    view.node.classList.toggle('card--highlighted', shown)
    return
  }
  const focus = view.node.querySelector<HTMLElement>('.quote-focus')
  if (focus && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    const segments = [...view.node.querySelectorAll<HTMLElement>('.quote-context .quote-highlight')]
    const source = segments[0]
    const range = document.createRange()
    const scale = parseFloat(getComputedStyle(source).fontSize) / parseFloat(getComputedStyle(focus).fontSize)
    const timing = { duration: 1450, easing: 'cubic-bezier(.4,0,.18,1)' }
    for (const animation of focus.getAnimations()) animation.cancel()
    focus.animate([{ opacity: 1 }, { opacity: 1 }], timing)
    for (const word of focus.querySelectorAll<HTMLElement>('.focus-word')) {
      // La frase está partida en tramos (uno por palabra); cada palabra ampliada sale del tramo que la contiene.
      const offset = Number(word.dataset.offset)
      const segment = segments.find(piece => offset >= Number(piece.dataset.offset) &&
        offset < Number(piece.dataset.offset) + piece.textContent!.length)
      if (!segment?.firstChild) continue
      const local = offset - Number(segment.dataset.offset)
      range.setStart(segment.firstChild, local)
      range.setEnd(segment.firstChild, Math.min(segment.textContent!.length, local + word.textContent!.length))
      const from = range.getBoundingClientRect()
      const running = word.getAnimations()
      const style = getComputedStyle(word)
      const interrupted = running.length ? { opacity: style.opacity, transform: style.transform } : null
      for (const animation of running) animation.cancel()
      const to = word.getBoundingClientRect()
      const inline = { opacity: 0, transform: `translate(${from.left - to.left}px,${from.top - to.top}px) scale(${scale})` }
      const expanded = { opacity: 1, transform: 'none' }
      word.animate([interrupted ?? (shown ? inline : expanded), shown ? expanded : inline], timing)
    }
  }
  view.node.classList.toggle('card--highlighted', shown)
}

// Marco de pantalla completa, debajo de la tarjeta, en el mismo escenario (.stage). Aparece con un fundido de 1,6 s
// y se queda quieto; sin marco o sin sesión no queda nada dibujado.
export function setFrame(stage: HTMLElement, appearance: Appearance | null, animated = true) {
  const current = stage.querySelector<HTMLElement>(':scope > .stage-frame')
  const frame = appearance?.frame === 'vineta' ? 'vineta' : null
  if (current?.dataset.frame === frame) return
  current?.remove()
  if (!frame) return
  const node = document.createElement('div')
  node.className = `stage-frame frame-${frame}`
  node.dataset.frame = frame
  node.setAttribute('aria-hidden', 'true')
  for (const name of ['m-oscuro', 'm-izq', 'm-filete', 'm-esq m-a', 'm-esq m-b', 'm-esq m-c', 'm-esq m-d']) part('span', name, node)
  stage.prepend(node)
  if (animated && !reducedMotion()) node.animate(appear, transition)
}

// Con una cita a la vista el marco suma un oscurecimiento suave a la izquierda, que entra y sale con ella.
export function setFrameQuote(stage: HTMLElement, shown: boolean) {
  stage.querySelector(':scope > .stage-frame')?.classList.toggle('con-cita', shown)
}

export function updateCardProgress(view: CardView, audio: HTMLMediaElement) {
  if (!view.progress || !view.time) return
  const duration = audio.duration
  view.progress.value = duration > 0 && Number.isFinite(duration) ? audio.currentTime / duration : 0
  const seconds = Math.floor(audio.currentTime)
  view.time.textContent = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
}

export function positionCard(node: HTMLElement, layout: CardLayout) {
  node.classList.add('card--positioned')
  node.style.setProperty('--layout-x', `${layout.x}%`)
  node.style.setProperty('--layout-y', `${layout.y}%`)
  node.style.setProperty('--layout-width', `${layout.width}cqw`)
  node.style.setProperty('--layout-base-width', `${layout.baseWidth}cqw`)
  node.style.setProperty('--layout-scale', String(layout.width / layout.baseWidth))
}

// Íconos de la despedida, dibujados para Margen con trazo fino (24 × 24): flecha de compartir, campana, manos juntas
// y pulgar arriba.
const farewellPaths: Readonly<Record<Exclude<FarewellIcon, 'none'>, readonly string[]>> = Object.freeze({
  share: ['M13.4 5.2 20.8 12l-7.4 6.8v-4.2c-4.7-.1-7.8 1.4-10.2 4.6.6-5.6 4.1-9.3 10.2-9.9Z'],
  bell: ['M12 3.2v1.3', 'M6.4 16.6v-5a5.6 5.6 0 0 1 11.2 0v5l1.6 1.9H4.8Z', 'M10.1 20.6a2 2 0 0 0 3.8 0',
    'M3.4 9.2a8.6 8.6 0 0 1 2.2-4.1', 'M20.6 9.2a8.6 8.6 0 0 0-2.2-4.1'],
  hands: ['M12 4.2v11.6', 'M12 4.2c-.4-1.5-2-1.5-2.3 0L7.6 12.6 3 17.4', 'M12 4.2c.4-1.5 2-1.5 2.3 0l2.1 8.4 4.6 4.8',
    'M12 15.8 7.4 21', 'M12 15.8l4.6 5.2', 'M2 16.4 8.4 22', 'M22 16.4 15.6 22'],
  thumbs: ['M7.5 10.5H4.2v9.3h3.3Z', 'M7.5 10.5l3.6-6.3c1.1 0 2 .9 1.8 2.1l-.6 3.4h5.6a2 2 0 0 1 2 2.4l-1.3 6.2a2 2 0 0 1-2 1.5H7.5'],
})

// El ícono va en la misma caja que la última palabra, para que nunca baje solo a otra línea, y entra y sale como una palabra más del título.
function appendFarewellIcon(title: HTMLElement, icon: FarewellIcon) {
  if (icon === 'none') return
  const svgNs = 'http://www.w3.org/2000/svg'
  const svg = document.createElementNS(svgNs, 'svg')
  svg.setAttribute('viewBox', '0 0 24 24')
  svg.setAttribute('aria-hidden', 'true')
  for (const d of farewellPaths[icon]) {
    const path = document.createElementNS(svgNs, 'path')
    path.setAttribute('d', d)
    svg.append(path)
  }
  const pair = part('span', 'telon-junto', title)
  const last = [...title.querySelectorAll('.telon-word')].at(-1)
  if (last) pair.append(last.closest('.telon-junto') ?? last, '\u00a0')
  part('span', `telon-word telon-icono telon-icono--${icon}`, pair).append(svg)
}

// Palabras de un título, cada una en su caja para entrar por separado.
function titleWords(title: HTMLElement, text: string, className: string) {
  for (const piece of text.split(/(\s+)/u)) {
    if (!piece.trim()) { title.append(piece); continue }
    part('span', className, title, piece)
  }
}

// Una palabra de una sola letra («y», «a») no queda colgando al final de la línea: va en la misma caja que la que sigue.
function joinShortWords(title: HTMLElement) {
  for (const word of [...title.querySelectorAll('.telon-word')]) {
    const next = word.nextElementSibling
    if (!/^\p{L}$/u.test(word.textContent ?? '') || !next || (word.nextSibling?.textContent ?? '').includes('\n')) continue
    const pair = document.createElement('span')
    pair.className = 'telon-junto'
    word.replaceWith(pair)
    pair.nextSibling?.remove()
    pair.append(word, '\u00a0', next)
  }
}

export function showCard(container: HTMLElement, card: Card, appearance: Appearance,
  options: { animated?: boolean; imageUrl?: string | null; videoUrl?: string | null; highlighted?: boolean } = {}): CardView {
  const layer = document.createElement('div')
  layer.className = 'stage-layer'
  const node = document.createElement('article')
  node.className = `card card--${card.kind}`
  const effect = card.kind === 'quote' ? null : entranceEffect(card)
  const visual = card.kind === 'image' || card.kind === 'video'
  // Efectos del encargo 4: cada uno trae su propio dibujo, no solo su entrada.
  const apertura = card.kind === 'cover' && effect === 'apertura'
  const revelado = visual && effect === 'revelado'
  const telon = card.kind === 'farewell'
  // La despedida con «Pantalla final de YouTube» (encargo 10) usa la misma letra, ícono y entrada del cierre de telón,
  // pero otra posición, otro velo y sin la regla ocre, que competiría con el círculo de suscribirse.
  const endScreen = telon && farewellLayout(card) === 'pantalla-final'
  // Las citas tienen sus colores por variante; la paleta del episodio sigue en el resto de las tarjetas.
  if (card.kind !== 'quote') node.dataset.palette = appearance.palette ?? 'graphite'
  node.classList.toggle('cover-editorial', card.kind === 'cover' && effect === 'editorial')
  node.classList.toggle('cover-apertura', apertura)
  node.classList.toggle('revelado', revelado)
  node.classList.toggle('telon', telon)
  node.classList.toggle('pantalla-final', endScreen)
  const alpha = cardOpacity(card, appearance) / 100
  if (apertura || telon) {
    // El velo cubre la salida entera desde una esquina; va detrás de la tarjeta, dentro de la misma capa.
    const velo = part('div', `stage-velo ${apertura ? 'velo-apertura' : endScreen ? 'velo-pantalla-final' : 'velo-telon'}`, layer)
    velo.setAttribute('aria-hidden', 'true')
    velo.style.setProperty('--velo-alpha', String(alpha))
  }
  if (node.classList.contains('cover-editorial')) part('span', 'cover-rule', node).setAttribute('aria-hidden', 'true')
  if (apertura || (telon && !endScreen)) part('span', apertura ? 'cover-rule apertura-regla' : 'telon-regla', node).setAttribute('aria-hidden', 'true')
  node.classList.toggle('card--highlighted', !!options.highlighted)
  node.style.setProperty('--card-width', `${apertura || telon ? standardWidth(card, appearance) : appearance.size}cqw`)
  node.style.setProperty('--card-alpha', String(alpha))
  node.style.setProperty('--text-scale', String((card.textSize ?? 100) / 100))
  const quote = card.kind === 'quote' ? buildQuote(node, card, appearance) : null
  if (card.layout) positionCard(node, card.layout)

  if (!quote && card.kind !== 'cover' && !visual && !telon) {
    const label = document.createElement('p')
    label.className = 'card-label'
    label.textContent = card.kind === 'farewell' ? 'Margen' : kinds[card.kind]
    node.append(label)
  }

  // En la Apertura, el Revelado y la despedida lo que está vacío no se dibuja ni deja hueco.
  if (!quote && (!visual || card.title) && !(revelado || ((apertura || telon) && !card.title.trim()))) {
    const title = document.createElement('h2')
    title.className = 'card-title'
    title.textContent = card.title || ' '
    if (node.classList.contains('cover-editorial') || apertura) {
      title.replaceChildren()
      titleWords(title, card.title, 'cover-word')
    }
    if (telon) {
      title.replaceChildren()
      titleWords(title, card.title, 'telon-word')
      joinShortWords(title)
      appendFarewellIcon(title, farewellIcon(card))
    }
    node.append(title)
  }
  let video: HTMLVideoElement | null = null
  if (card.kind === 'video' && options.videoUrl) {
    video = document.createElement('video')
    video.className = 'card-video'
    video.preload = 'auto'
    video.playsInline = true
    video.setAttribute('aria-label', card.title || 'Video del episodio')
    video.src = options.videoUrl
    if (revelado) part('div', 'photo-frame', node).append(video)
    else node.append(video)
  }

  let image: HTMLImageElement | null = null
  if (card.kind === 'image' && options.imageUrl) {
    image = document.createElement('img')
    image.className = 'card-image'
    image.alt = card.title || 'Imagen del episodio'
    image.draggable = false
    image.src = options.imageUrl
    if (card.photoFocus) {
      image.style.transformOrigin = card.photoFocus
      if (revelado) image.style.objectPosition = card.photoFocus
    }
    if (card.photoFocus || revelado) part('div', 'photo-frame', node).append(image)
    else node.append(image)
  }

  // Pie de la copia: el título en cursiva y, si lo hay, el texto en versalitas.
  if (revelado && (card.title.trim() || card.text.trim())) {
    const caption = part('p', 'revelado-pie', node)
    if (card.text.trim()) part('span', 'revelado-nota', caption, card.text)
    if (card.title.trim()) part('em', 'revelado-titulo', caption, card.title)
  }

  const detail = quote || revelado || ((apertura || telon) && !card.text.trim()) ? '' : card.text
  if (detail) {
    const text = document.createElement('p')
    text.className = telon ? 'card-detail telon-firma' : 'card-detail'
    text.textContent = detail
    node.append(text)
  }

  let speaker: HTMLButtonElement | null = null
  let progress: HTMLProgressElement | null = null
  let time: HTMLElement | null = null
  if (card.audio || video) {
    const audio = document.createElement('div')
    audio.className = 'card-audio'
    speaker = document.createElement('button')
    speaker.type = 'button'
    speaker.className = 'card-speaker'
    setSpeakerPlaying(speaker, false, !!video)
    const ns = 'http://www.w3.org/2000/svg'
    const icon = document.createElementNS(ns, 'svg')
    icon.setAttribute('viewBox', '0 0 24 24')
    icon.setAttribute('aria-hidden', 'true')
    const symbol = document.createElementNS(ns, 'path')
    symbol.setAttribute('d', video ? 'M8 5l12 7-12 7z' : 'M3 9h4l5-4v14l-5-4H3z M15 9a4 4 0 0 1 0 6 M17.5 6.5a7.5 7.5 0 0 1 0 11')
    icon.append(symbol)
    speaker.append(icon)
    progress = document.createElement('progress')
    progress.setAttribute('aria-label', video ? 'Progreso del video' : 'Progreso del extracto')
    progress.max = 1
    progress.value = 0
    time = document.createElement('span')
    time.textContent = '0:00'
    audio.append(speaker, progress, time)
    ;(quote ?? node).append(audio)
  }

  layer.append(node)
  const animated = swapLayer(container, layer, options.animated ?? true, apertura || revelado || telon)
  // Las citas entran con el efecto de su variante (enterQuote); el efecto elegido en el editor es para el resto.
  if (animated && !quote) {
    if (card.photoFocus && image && !revelado) image.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.04)' }],
      { ...transition, duration: 8000 })
    if (node.classList.contains('cover-editorial')) {
      const words = node.querySelectorAll('.cover-word')
      words.forEach((word, index) => {
        word.animate([
          { opacity: 0, maskPosition: '0% 100%', transform: 'translateY(.22em)' },
          { opacity: 1, maskPosition: '0% 0%', transform: 'none' },
        ], { ...transition, duration: 2100, delay: 260 + index * Math.min(135, 1100 / words.length), easing: settle })
      })
      node.querySelector('.card-detail')?.animate([{ opacity: 0, transform: 'translateX(-.45cqw)' }, { opacity: 1, transform: 'none' }],
        { ...transition, duration: 1650, delay: 1300, easing: settle })
      node.querySelector('.cover-rule')?.animate([{ transform: 'scaleX(0)' }, { transform: 'scaleX(1)' }],
        { ...transition, duration: 1250, easing: settle })
    }
    if (apertura) { // estudios/diseno-tarjetas/maquetas/variantes.js, portada
      const timing = { easing: settle, fill: 'both' } as const
      layer.querySelector('.stage-velo')?.animate(appear, { ...transition, duration: 1400 })
      node.querySelector('.apertura-regla')?.animate({ transform: ['scaleX(0)', 'scaleX(1)'] }, { ...timing, duration: 900, delay: 600 })
      const words = [...node.querySelectorAll('.cover-word')]
      words.forEach((word, index) => word.animate(
        { opacity: [0, 1], transform: ['translateY(.3em)', 'none'], filter: ['blur(10px)', 'blur(0)'] },
        { ...timing, duration: 1300, delay: 900 + index * 110 }))
      const after = 900 + words.length * 110 + 300
      const subtitle = node.querySelector('.card-detail')
      subtitle?.animate({ opacity: [0, 1], letterSpacing: ['.12em', '0em'] }, { ...timing, duration: 1500, delay: after })
      // El reproductor del tramo de la portada entra cuando el subtítulo ya terminó de abrirse (encargo 5).
      node.querySelector('.card-audio')?.animate(appear, { ...timing, duration: 700, delay: after + (subtitle ? 1300 : 300) })
    }
    if (revelado) { // la copia entra sobreexpuesta y se revela; el video, solo en su cuadro quieto
      const timing = { easing: settle, fill: 'both' } as const
      node.animate({ opacity: [0, 1], transform: ['translateY(1cqw)', 'none'] }, { ...timing, duration: 900 })
      const copy = image ?? video
      const exposure = copy?.animate({ filter: ['brightness(1.9) contrast(.6) saturate(.4)', 'brightness(1) contrast(1) saturate(1)'] },
        { ...timing, duration: 1700, delay: 300 })
      if (exposure) exposure.onfinish = () => exposure.cancel()
      // Nunca hay filtro sobre el video en marcha: si se reproduce antes, el revelado termina de golpe.
      video?.addEventListener('play', () => exposure?.finish(), { once: true })
      image?.animate({ transform: ['scale(1.07)', 'scale(1)'] }, { duration: 9000, delay: 300, easing: 'linear', fill: 'both' })
      for (const piece of node.querySelectorAll('.revelado-pie, .card-audio')) piece.animate(appear, { ...timing, duration: 700, delay: 1300 })
    }
    if (telon) { // cierre de telón: velo desde abajo, título palabra por palabra y la firma que cierra su espaciado
      const timing = { easing: settle, fill: 'both' } as const
      layer.querySelector('.stage-velo')?.animate(appear, { ...transition, duration: 1200 })
      node.querySelector('.telon-regla')?.animate({ transform: ['scaleX(0)', 'scaleX(1)'] }, { ...timing, duration: 800, delay: 300 })
      const words = [...node.querySelectorAll('.telon-word')]
      words.forEach((word, index) => word.animate({ opacity: [0, 1], filter: ['blur(8px)', 'blur(0)'] },
        { ...timing, duration: 1200, delay: 500 + index * 160 }))
      const after = Math.max(1300, 500 + words.length * 160)
      node.querySelector('.telon-firma')?.animate({ opacity: [0, 1], letterSpacing: ['.45em', '.26em'] }, { ...timing, duration: 1400, delay: after })
      node.querySelector('.card-audio')?.animate(appear, { ...timing, duration: 700, delay: after + 600 })
    }
    if (effect === 'gallery') {
      const visual = image?.parentElement?.classList.contains('photo-frame') ? image.parentElement : image ?? video
      visual?.animate([{ clipPath: 'inset(0 48% 0 48%)' }, { clipPath: 'inset(0)' }],
        { ...transition, duration: 2400, easing: 'cubic-bezier(.65,0,.2,1)' })
      node.querySelector('.card-detail')?.animate([{ opacity: 0 }, { opacity: 1 }],
        { ...transition, duration: 1250, delay: 1200 })
    }
    if (effect === 'rise' && !telon) node.animate([{ transform: 'translateY(1.6cqw)' }, { transform: 'translateY(0)' }], transition)
    if (effect === 'reveal' && !telon) node.animate([{ clipPath: 'inset(-3cqw 100% -3cqw -3cqw)' }, { clipPath: 'inset(-3cqw)' }], transition)
  }
  return { node, image, video, speaker, progress, time }
}
