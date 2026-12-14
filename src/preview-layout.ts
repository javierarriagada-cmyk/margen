import { layoutWidth } from './model.js'
import type { CardLayout } from './model.js'

type Placement = Omit<CardLayout, 'baseWidth'>

export function enablePreviewLayout(output: HTMLElement, apply: (node: HTMLElement, layout: Placement, commit: boolean) => void) {
  function geometry(card: HTMLElement) {
    const box = card.getBoundingClientRect()
    const frame = output.getBoundingClientRect()
    return { left: box.left - frame.left, top: box.top - frame.top, width: box.width, frame }
  }

  function bounded(value: number, min: number, max: number) {
    return Math.round(Math.max(min, Math.min(max, value)) * 100) / 100
  }

  function place(card: HTMLElement, left: number, top: number, targetWidth: number) {
    const { frame } = geometry(card)
    if (!frame.width || !frame.height) return
    const width = bounded(targetWidth / frame.width * 100, layoutWidth.min, layoutWidth.max)
    const x = bounded(left / frame.width * 100, 0, 100 - width)
    // The final height depends on how the title wraps at the new width.
    apply(card, { x, y: 0, width }, false)
    const travel = frame.height - card.getBoundingClientRect().height
    const y = travel > 0 ? bounded(top / travel * 100, 0, 100) : 0
    apply(card, { x, y, width }, true)
  }

  let drag: { card: HTMLElement; start: ReturnType<typeof geometry>; id: number; x: number; y: number; resize: boolean; moved: boolean } | null = null
  output.addEventListener('pointerdown', (event) => {
    const target = event.target as HTMLElement
    const card = target.closest<HTMLElement>('[data-preview-movable]')
    if (!output.classList.contains('layout-enabled') || !card || target.closest('button') || event.button !== 0 || drag) return
    event.preventDefault()
    card.focus({ preventScroll: true })
    output.setPointerCapture(event.pointerId)
    drag = { card, start: geometry(card), id: event.pointerId, x: event.clientX, y: event.clientY,
      resize: !!target.closest('.preview-resize'), moved: false }
  })
  output.addEventListener('pointermove', (event) => {
    if (!output.classList.contains('layout-enabled') || !drag || drag.id !== event.pointerId || !drag.card.isConnected) return
    const dx = event.clientX - drag.x
    const dy = event.clientY - drag.y
    if (!drag.moved && Math.hypot(dx, dy) < 3) return
    drag.moved = true
    const { start, card } = drag
    if (drag.resize) place(card, start.left, start.top, start.width + (Math.abs(dx) >= Math.abs(dy) ? dx : dy))
    else place(card, start.left + dx, start.top + dy, start.width)
  })
  output.addEventListener('pointerup', () => { drag = null })
  output.addEventListener('pointercancel', () => { drag = null })
  output.addEventListener('lostpointercapture', () => { drag = null })
  output.addEventListener('keydown', (event) => {
    const target = event.target as HTMLElement
    const card = target.closest<HTMLElement>('[data-preview-movable]')
    if (!output.classList.contains('layout-enabled') || !card || target.closest('button') || event.altKey || event.ctrlKey || event.metaKey) return
    const { left, top, width, frame } = geometry(card)
    const direction = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key]
    if (!direction) return
    event.preventDefault()
    const [dx, dy] = direction
    if (event.shiftKey) place(card, left, top, width + (dx - dy) * frame.width * .01)
    else place(card, left + dx * frame.width * .01, top + dy * frame.height * .01, width)
  })
}
