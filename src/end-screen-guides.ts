import { endScreenSlots, farewellLayout } from './model.js'
import type { Card } from './model.js'

// Marcas de los dos espacios de la pantalla final de YouTube (encargo 10): línea punteada ocre y su nombre, para que
// Javier vea dónde pondrá YouTube Studio el video recomendado y el botón de suscribirse. Son solo una guía del editor:
// este módulo lo importa únicamente editor.ts, el servidor no lo entrega y su estilo vive en editor.css, así que las
// marcas nunca llegan a la Fuente de navegador de OBS ni quedan en la grabación.
// Van en la capa de la tarjeta y no dentro de ella: mover o redimensionar la frase no mueve los espacios, que YouTube
// fija en el lienzo.
export function markEndScreen(layer: HTMLElement | null, card: Card): HTMLElement[] {
  if (!layer || card.kind !== 'farewell' || farewellLayout(card) !== 'pantalla-final') return []
  const marks = document.createElement('div')
  marks.className = 'endscreen-guides'
  marks.setAttribute('aria-hidden', 'true')
  const slots = Object.entries(endScreenSlots).map(([name, slot]) => {
    const box = document.createElement('div')
    box.className = `endscreen-slot endscreen-slot--${name}`
    box.style.left = `${slot.x}%`
    box.style.top = `${slot.y}%`
    box.style.width = `${slot.width}%`
    box.style.height = `${slot.height}%`
    const label = document.createElement('span')
    label.className = 'endscreen-label'
    label.textContent = slot.label
    box.append(label)
    marks.append(box)
    return box
  })
  // Encima del velo y debajo de la frase.
  const velo = layer.querySelector(':scope > .stage-velo')
  if (velo) velo.after(marks)
  else layer.prepend(marks)
  return slots
}
