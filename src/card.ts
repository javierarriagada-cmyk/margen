import { cardOpacity, entranceEffect, kinds, quoteVariant, quoteWidth, validHighlight } from './model.js'
import type { Appearance, Card, CardLayout, QuoteHighlight } from './model.js'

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

function part<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, parent?: Node, text?: string) {
  const node = document.createElement(tag)
  node.className = className
  if (text !== undefined) node.textContent = text
  parent?.appendChild(node)
  return node
}

// Una pieza de la entrada. Nada termina después de los 2,8 s: si una estrofa larga empujaría la
// atribución o el reproductor más allá, esa pieza empieza antes.
function enter(node: Element | null | undefined, frames: PropertyIndexedKeyframes | Keyframe[], duration: number, delay: number, offset: number) {
  if (!node) return
  const start = Math.max(0, Math.min(delay, entranceLimit - duration))
  node.animate(frames, { duration, delay: start + offset, easing: settle, fill: 'both' })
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
    words.forEach((word, index) => enter(word, { opacity: [0, 1], transform: ['translateY(.15em)', 'none'], filter: ['blur(4px)', 'blur(0)'] },
      600, 500 + index * pace, offset))
    const after = 600 + words.length * pace + 200
    enter(author, appear, 600, after, offset)
    enter(audio, appear, 600, after + (author ? 250 : 0), offset)
  }
}

// Salida común a las cinco: renglones en orden inverso y después el fondo. Devuelve cuánto dura.
function exitQuote(node: HTMLElement) {
  node.querySelector('.quote-transition-frame')?.getAnimations().forEach(animation => animation.finish())
  const parts = [...node.querySelectorAll<HTMLElement>('.quote-line, .quote-focus, .card-detail, .card-audio')].reverse()
  const step = Math.min(60, 900 / Math.max(1, parts.length))
  const timing = { duration: 450, easing: settleOut, fill: 'both' } as const
  parts.forEach((piece, index) => {
    const opacity = getComputedStyle(piece).opacity
    piece.animate({ opacity: [opacity, '0'], filter: ['blur(0)', 'blur(4px)'], transform: ['none', 'translateY(-.25cqw)'] },
      { ...timing, delay: index * step })
  })
  const end = parts.length * step + 250
  for (const layer of node.querySelectorAll('.q-decor:not(.q-filete), .q-regla, .q-filete-autor')) {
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
    } else title.append(quoteLines(card.text, range))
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

function swapLayer(container: HTMLElement, layer: HTMLElement | null, animated: boolean) {
  if (!animated || matchMedia('(prefers-reduced-motion: reduce)').matches) {
    if (layer) container.replaceChildren(layer)
    else container.replaceChildren()
    return false
  }
  const previous = container.querySelector<HTMLElement>('.stage-layer:not(.stage-layer--outgoing)')
  if (!previous && !layer) return true
  for (const old of container.querySelectorAll('.stage-layer--outgoing')) old.remove()
  const oldQuote = previous?.querySelector<HTMLElement>(':scope > .card--quote') ?? null
  const newQuote = layer?.querySelector<HTMLElement>(':scope > .card--quote') ?? null
  if (previous && layer && oldQuote && newQuote && oldQuote.dataset.variant === newQuote.dataset.variant) {
    container.append(layer)
    changeQuote(previous, layer)
    return true
  }
  if (previous && oldQuote) {
    // Una cita sale con la salida común de las variantes.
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
    else layer.animate([{ opacity: 0 }, { opacity: 1 }], transition)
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

export function setQuoteHighlight(view: CardView, shown: boolean) {
  if (view.node.classList.contains('card--highlighted') === shown) return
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

export function showCard(container: HTMLElement, card: Card, appearance: Appearance,
  options: { animated?: boolean; imageUrl?: string | null; videoUrl?: string | null; highlighted?: boolean } = {}): CardView {
  const layer = document.createElement('div')
  layer.className = 'stage-layer'
  const node = document.createElement('article')
  node.className = `card card--${card.kind}`
  // Las citas tienen sus colores por variante; la paleta del episodio sigue en el resto de las tarjetas.
  if (card.kind !== 'quote') node.dataset.palette = appearance.palette ?? 'graphite'
  node.classList.toggle('cover-editorial', card.kind === 'cover' && entranceEffect(card) === 'editorial')
  if (node.classList.contains('cover-editorial')) {
    const rule = document.createElement('span')
    rule.className = 'cover-rule'
    rule.setAttribute('aria-hidden', 'true')
    node.append(rule)
  }
  node.classList.toggle('card--highlighted', !!options.highlighted)
  node.style.setProperty('--card-width', `${appearance.size}cqw`)
  node.style.setProperty('--card-alpha', String(cardOpacity(card, appearance) / 100))
  node.style.setProperty('--text-scale', String((card.textSize ?? 100) / 100))
  const quote = card.kind === 'quote' ? buildQuote(node, card, appearance) : null
  if (card.layout) positionCard(node, card.layout)

  const visual = card.kind === 'image' || card.kind === 'video'
  if (!quote && card.kind !== 'cover' && !visual) {
    const label = document.createElement('p')
    label.className = 'card-label'
    label.textContent = card.kind === 'farewell' ? 'Margen' : kinds[card.kind]
    node.append(label)
  }

  if (!quote && (!visual || card.title)) {
    const title = document.createElement('h2')
    title.className = 'card-title'
    title.textContent = card.title || ' '
    if (node.classList.contains('cover-editorial')) {
      title.replaceChildren()
      for (const part of card.title.split(/(\s+)/u)) {
        if (!part.trim()) { title.append(part); continue }
        const word = document.createElement('span')
        word.className = 'cover-word'
        word.textContent = part
        title.append(word)
      }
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
    node.append(video)
  }

  let image: HTMLImageElement | null = null
  if (card.kind === 'image' && options.imageUrl) {
    image = document.createElement('img')
    image.className = 'card-image'
    image.alt = card.title || 'Imagen del episodio'
    image.draggable = false
    image.src = options.imageUrl
    if (card.photoFocus) {
      const frame = document.createElement('div')
      frame.className = 'photo-frame'
      image.style.transformOrigin = card.photoFocus
      frame.append(image)
      node.append(frame)
    } else node.append(image)
  }

  const detail = quote ? '' : card.text
  if (detail) {
    const text = document.createElement('p')
    text.className = 'card-detail'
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
  const animated = swapLayer(container, layer, options.animated ?? true)
  // Las citas entran con el efecto de su variante (enterQuote); el efecto elegido en el editor es para el resto.
  if (animated && !quote) {
    const effect = entranceEffect(card)
    if (card.photoFocus && image) image.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.04)' }],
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
    if (effect === 'gallery') {
      const visual = image?.parentElement?.classList.contains('photo-frame') ? image.parentElement : image ?? video
      visual?.animate([{ clipPath: 'inset(0 48% 0 48%)' }, { clipPath: 'inset(0)' }],
        { ...transition, duration: 2400, easing: 'cubic-bezier(.65,0,.2,1)' })
      node.querySelector('.card-detail')?.animate([{ opacity: 0 }, { opacity: 1 }],
        { ...transition, duration: 1250, delay: 1200 })
    }
    if (effect === 'rise') node.animate([{ transform: 'translateY(1.6cqw)' }, { transform: 'translateY(0)' }], transition)
    if (effect === 'reveal') node.animate([{ clipPath: 'inset(-3cqw 100% -3cqw -3cqw)' }, { clipPath: 'inset(-3cqw)' }], transition)
  }
  return { node, image, video, speaker, progress, time }
}
