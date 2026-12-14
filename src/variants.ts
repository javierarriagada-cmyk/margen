// Alternancia automática de variantes de cita (estudios/diseno-tarjetas/maquetas/alternancia.js).
// Una regla fija, sin IA, que mira solo el texto de cada cita y su lugar en el guion: el mismo
// guion da siempre la misma secuencia. Pegar guion la aplica al crear las citas; después Javier
// cambia cualquiera a mano y Margen no la vuelve a tocar. Este módulo no toca el DOM.

import type { QuoteVariant } from './model.js'

export type CitaParaVariante = { texto: string; repetida?: boolean }
export type VarianteAsignada = { variante: QuoteVariant; motivo: string }

// Versos de la cita: Pegar guion ya convirtió cada «/» en un salto de línea.
export function versos(texto: string) {
  return texto.split('\n').filter((verso) => verso.trim()).length
}

const nombre: Record<QuoteVariant, string> = { grafito: 'Grafito', verso: 'Verso', pagina: 'Página', epigrafe: 'Epígrafe', cierre: 'Cierre' }

function proponer(cita: CitaParaVariante, indice: number, total: number): VarianteAsignada {
  const largo = cita.texto.replace(/\s+/g, ' ').trim().length
  const lineas = versos(cita.texto)
  if (indice === total - 1 && total > 1) return largo <= 160
    ? { variante: 'cierre', motivo: 'última cita' }
    : { variante: 'pagina', motivo: 'última cita, demasiado larga para Cierre' }
  if (indice === 0) return lineas <= 3 && largo <= 180
    ? { variante: 'epigrafe', motivo: 'primera cita, corta' }
    : { variante: 'pagina', motivo: 'primera cita, larga' }
  if (cita.repetida) return { variante: 'verso', motivo: 'cita repetida' }
  if (lineas >= 4 || largo > 130) return { variante: 'pagina', motivo: `${lineas} versos, ${largo} caracteres` }
  if (lineas === 1 && largo <= 90) return { variante: 'verso', motivo: `un verso, ${largo} caracteres` }
  return { variante: 'grafito', motivo: `${lineas} versos, ${largo} caracteres` }
}

export function asignarVariantes(citas: readonly CitaParaVariante[]): VarianteAsignada[] {
  const total = citas.length
  const salida = citas.map((cita, indice) => proponer(cita, indice, total))
  // Ritmo: se corrige en orden, mirando lo ya decidido. La primera y la última no se tocan.
  for (let i = 1; i < total - 1; i++) {
    const anterior = salida[i - 1]
    const actual = salida[i]
    if (actual.variante === 'verso' && anterior.variante === 'verso') {
      salida[i] = { variante: 'grafito', motivo: `${actual.motivo}; Grafito para no repetir Verso` }
    } else if (i >= 2 && actual.variante === anterior.variante && anterior.variante === salida[i - 2].variante) {
      const otra: QuoteVariant = actual.variante === 'grafito' ? 'pagina' : 'grafito'
      salida[i] = { variante: otra, motivo: `${actual.motivo}; ${nombre[otra]} para cortar tres iguales` }
    }
  }
  return salida
}
