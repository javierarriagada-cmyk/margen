import { asignarVariantes } from './variants.js'
import type { Card } from './model.js'

// Tarjetas de un episodio armado con Pegar guion: la portada con el título del guion y la Apertura, cada cita con
// la variante que propone la alternancia y el marcatexto, y la despedida tal como venía.
export function scriptEpisodeCards(cover: Card, farewell: Card, title: string, quotes: readonly { texto: string }[],
  newId: () => string = () => crypto.randomUUID()): Card[] {
  const variants = asignarVariantes(quotes)
  return [
    { ...cover, title, text: '', entranceEffect: 'apertura' },
    ...quotes.map(({ texto }, index): Card => ({
      id: newId(), kind: 'quote', title: '', text: texto, variant: variants[index].variante, highlightMode: 'marker',
    })),
    farewell,
  ]
}

// Una tarjeta nueva hecha con «+»: las citas nacen con el marcatexto, las imágenes y los videos con el revelado.
export function newMiddleCard(kind: Card['kind'], id: string): Card {
  const card: Card = { id, kind, title: '', text: '' }
  if (kind === 'quote') Object.assign(card, { variant: 'grafito', highlightMode: 'marker' })
  if (kind === 'image' || kind === 'video') card.entranceEffect = 'revelado'
  return card
}
