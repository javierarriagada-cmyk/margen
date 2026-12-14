import { entranceEffect, kinds, validHighlight } from './model.js'
import type { Appearance, Card, CardLayout } from './model.js'

export type CardView = {
  node: HTMLElement; image: HTMLImageElement | null; video: HTMLVideoElement | null; speaker: HTMLButtonElement | null;
  progress: HTMLProgressElement | null; time: HTMLElement | null;
}
const transition = { duration: 1600, easing: 'ease-in-out', fill: 'both' } as const
const settle = 'cubic-bezier(.22, 1, .36, 1)'

function changeQuote(previous: HTMLElement, layer: HTMLElement) {
  const oldCard = previous.querySelector<HTMLElement>('.card--quote')!
  const newCard = layer.querySelector<HTMLElement>('.card--quote')!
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
  frame.style.background = paint.backgroundColor
  frame.style.borderTop = paint.borderTop
  frame.style.boxShadow = paint.boxShadow
  layer.prepend(frame)
  layer.style.isolation = 'isolate'
  previous.classList.add('stage-layer--outgoing')
  previous.inert = true
  for (const card of [oldCard, newCard]) card.classList.add('quote-transition-content')
  // The shared panel must sit behind both sets of lettering.
  layer.after(previous)
  for (const child of oldCard.children) {
    child.animate([{ opacity: getComputedStyle(child).opacity }, { opacity: 0 }], { ...transition, duration: 650 })
  }
  for (const child of newCard.children) {
    const delay = child.classList.contains('card-detail') ? 1080 : 760
    child.animate([{ opacity: 0, transform: 'translateY(.25cqw)' }, { opacity: 1, transform: 'none' }],
      { ...transition, easing: settle, duration: 1100, delay })
  }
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
  const quoteChange = !!previous?.querySelector('.card--quote') && !!layer?.querySelector('.card--quote')
  if (quoteChange && previous && layer) {
    container.append(layer)
    changeQuote(previous, layer)
    return true
  }
  if (previous) {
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
    layer.animate([{ opacity: 0 }, { opacity: 1 }], transition)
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
    const source = view.node.querySelector<HTMLElement>('.quote-highlight')!
    const range = document.createRange()
    const scale = parseFloat(getComputedStyle(source).fontSize) / parseFloat(getComputedStyle(focus).fontSize)
    const timing = { duration: 1450, easing: 'cubic-bezier(.4,0,.18,1)' }
    for (const animation of focus.getAnimations()) animation.cancel()
    focus.animate([{ opacity: 1 }, { opacity: 1 }], timing)
    for (const word of focus.querySelectorAll<HTMLElement>('.focus-word')) {
      const offset = Number(word.dataset.offset)
      range.setStart(source.firstChild!, offset)
      range.setEnd(source.firstChild!, offset + word.textContent!.length)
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
  node.dataset.palette = appearance.palette ?? 'graphite'
  node.classList.toggle('cover-editorial', card.kind === 'cover' && entranceEffect(card) === 'editorial')
  if (node.classList.contains('cover-editorial')) {
    const rule = document.createElement('span')
    rule.className = 'cover-rule'
    rule.setAttribute('aria-hidden', 'true')
    node.append(rule)
  }
  node.classList.toggle('card--highlighted', !!options.highlighted)
  node.style.setProperty('--card-width', `${appearance.size}cqw`)
  node.style.setProperty('--card-alpha', String((card.opacity ?? appearance.opacity) / 100))
  node.style.setProperty('--text-scale', String((card.textSize ?? 100) / 100))
  if (card.layout) positionCard(node, card.layout)

  const visual = card.kind === 'image' || card.kind === 'video'
  if (card.kind !== 'cover' && !visual) {
    const label = document.createElement('p')
    label.className = 'card-label'
    label.textContent = card.kind === 'farewell' ? 'Margen' : kinds[card.kind]
    node.append(label)
  }

  if (card.kind === 'quote' ? card.text : !visual || card.title) {
    const title = document.createElement(card.kind === 'quote' ? 'blockquote' : 'h2')
    title.className = 'card-title'
    if (card.kind === 'quote' && validHighlight(card.text, card.highlight)) {
      const { start, end } = card.highlight
      const phrase = document.createElement('span')
      phrase.className = 'quote-highlight'
      phrase.textContent = card.text.slice(start, end)
      const context = document.createElement('span')
      context.append(`“${card.text.slice(0, start)}`, phrase, `${card.text.slice(end)}”`)
      title.append(context)
      if (card.highlightMode === 'expand') {
        title.classList.add('quote-reading')
        context.className = 'quote-context'
        const focus = document.createElement('span')
        focus.className = 'quote-focus'
        focus.setAttribute('aria-hidden', 'true')
        const selected = phrase.textContent ?? ''
        for (const match of selected.matchAll(/\s+|\S+/gu)) {
          if (!match[0].trim()) { focus.append(match[0]); continue }
          const word = document.createElement('span')
          word.className = 'focus-word'
          word.dataset.offset = String(match.index)
          word.textContent = match[0]
          focus.append(word)
        }
        title.append(focus)
      }
    } else if (card.kind === 'quote') {
      title.textContent = `“${card.text}”`
    } else {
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

  const detail = card.kind === 'quote' ? card.title : card.text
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
    node.append(audio)
  }

  layer.append(node)
  const animated = swapLayer(container, layer, options.animated ?? true)
  if (animated) {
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
