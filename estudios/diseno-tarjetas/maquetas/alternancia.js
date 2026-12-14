// Alternancia automática de variantes: una regla fija, sin IA, que mira solo el texto de cada cita
// y su lugar en el guion. Mismo guion → misma secuencia, siempre.
//
// asignarVariantes(citas) recibe [{ texto, repetida }] (lo que entrega buildScript de Pegar guion,
// con «/» ya convertido en salto de línea) y devuelve [{ variante, motivo }] en el mismo orden.
// Javier puede cambiar cualquier variante a mano: la regla solo propone.

// Versos de la cita: Pegar guion ya convirtió cada «/» en un salto de línea.
export function versos(texto) {
  return texto.split('\n').filter(v => v.trim()).length
}

export const REGLAS = [
  'Última cita del guion → Cierre (si pasa de 160 caracteres, Página).',
  'Primera cita → Epígrafe si tiene hasta 3 versos y 180 caracteres; si no, Página.',
  'Cita repetida (el estribillo que vuelve) → Verso, para que se reconozca.',
  'Cuatro versos o más, o más de 130 caracteres → Página (la hoja aguanta texto largo).',
  'Un solo verso de hasta 90 caracteres → Verso.',
  'El resto → Grafito (la tarjeta de base).',
  'Correcciones de ritmo: nunca dos Verso seguidos (el segundo pasa a Grafito) y nunca tres iguales seguidas (la tercera alterna Grafito ↔ Página).',
]

export function asignarVariantes(citas) {
  const n = citas.length
  const salida = citas.map((c, i) => {
    const largo = c.texto.replace(/\s+/g, ' ').trim().length
    const l = versos(c.texto)
    if (i === n - 1 && n > 1) return largo <= 160
      ? { variante: 'cierre', motivo: 'última cita' }
      : { variante: 'pagina', motivo: 'última cita, demasiado larga para Cierre' }
    if (i === 0) return l <= 3 && largo <= 180
      ? { variante: 'epigrafe', motivo: 'primera cita, corta' }
      : { variante: 'pagina', motivo: 'primera cita, larga' }
    if (c.repetida) return { variante: 'verso', motivo: 'cita repetida' }
    if (l >= 4 || largo > 130) return { variante: 'pagina', motivo: `${l} versos, ${largo} caracteres` }
    if (l === 1 && largo <= 90) return { variante: 'verso', motivo: `un verso, ${largo} caracteres` }
    return { variante: 'grafito', motivo: `${l} versos, ${largo} caracteres` }
  })
  // Ritmo: se corrige en orden, mirando lo ya decidido. La primera y la última no se tocan.
  for (let i = 1; i < n - 1; i++) {
    const a = salida[i - 1], b = salida[i]
    if (b.variante === 'verso' && a.variante === 'verso') salida[i] = { variante: 'grafito', motivo: b.motivo + '; Grafito para no repetir Verso' }
    else if (i >= 2 && b.variante === a.variante && a.variante === salida[i - 2].variante) {
      const otra = b.variante === 'grafito' ? 'pagina' : 'grafito'
      salida[i] = { variante: otra, motivo: b.motivo + `; ${otra === 'pagina' ? 'Página' : 'Grafito'} para cortar tres iguales` }
    }
  }
  return salida
}
