// Interpretación del guion pegado desde Google Docs. Este módulo no toca el DOM ni Electron
// para que las reglas puedan probarse con `node --test` usando fragmentos armados a mano.

export type Fragmento = { texto: string; rojo: boolean; titulo: boolean; finDeParrafo: boolean }
export type Propuesta = { texto: string; repetida: boolean }
export type GuionImportado = { titulo: string; citas: Propuesta[]; avisos: string[] }

type Tramo = { texto: string; parrafo: number }

const comillas = '«»“”"'
const letra = /\p{L}/u
const esComilla = (caracter: string | undefined) => !!caracter && comillas.includes(caracter)

// Se normaliza aquí y no en el recorrido HTML: Google Docs entrega espacios como &nbsp; y
// a veces los duplica, y la tarjeta solo debe recibir texto limpio.
function espacios(texto: string) {
  return texto.replace(/[\s ]+/gu, ' ').trim()
}

// La tarjeta ya dibuja sus propias comillas (src/card.ts), así que se quitan las del guion.
// El punto solo se quita cuando queda pegado afuera de una comilla de cierre («…».), porque
// un punto dentro de la cita es parte del verso.
function quitarComillas(texto: string) {
  let resultado = texto.trim()
  for (;;) {
    const antes = resultado
    while (esComilla(resultado[0])) resultado = resultado.slice(1).trimStart()
    if (resultado.endsWith('.') && esComilla(resultado.at(-2))) resultado = resultado.slice(0, -1)
    while (esComilla(resultado.at(-1))) resultado = resultado.slice(0, -1).trimEnd()
    if (resultado === antes) return resultado
  }
}

// Cada « / » del guion marca un corte de verso; en la tarjeta se vuelve un salto de línea.
function limpiar(texto: string) {
  const lineas = quitarComillas(texto.replace(/[ \t ]+\/[ \t ]+/gu, '\n'))
    .split('\n').map(espacios).filter(Boolean)
  return quitarComillas(lineas.join('\n'))
}

function abreSinCerrar(texto: string) {
  return texto.lastIndexOf('«') > texto.lastIndexOf('»')
}

function cierraAbierta(texto: string) {
  const cierre = texto.indexOf('»')
  const apertura = texto.indexOf('«')
  return cierre >= 0 && (apertura < 0 || cierre < apertura)
}

// Para detectar una repetición importan las palabras, no la puntuación ni las mayúsculas:
// el mismo verso suele volver a aparecer con otra mayúscula inicial o con un punto final.
function palabras(texto: string) {
  return ` ${texto.toLocaleLowerCase('es').replace(/[^\p{L}\p{N}]+/gu, ' ').trim()} `
}

function muestra(texto: string) {
  return espacios(texto) || 'espacio'
}

export function buildScript(fragmentos: Fragmento[]): GuionImportado {
  const avisos: string[] = []
  let titulo = ''
  let parrafoTitulo = -1
  const tramos: Tramo[] = []
  let parrafo = 0
  let rojo: Tramo | null = null
  // Un espacio negro entre dos trozos rojos no debe cortar la cita: Google Docs suele dar
  // a los espacios el formato del texto vecino. Se guarda y solo se agrega si sigue más rojo.
  let espacioPendiente = ''

  const cerrarTramo = () => {
    if (rojo) tramos.push(rojo)
    rojo = null
    espacioPendiente = ''
  }

  for (const fragmento of fragmentos) {
    if (fragmento.titulo && parrafoTitulo < 0 && letra.test(fragmento.texto)) parrafoTitulo = parrafo
    if (parrafo === parrafoTitulo) {
      // La portada toma el párrafo del título completo, aunque venga en varios trozos.
      titulo += fragmento.texto
    } else if (fragmento.rojo) {
      if (rojo) rojo.texto += espacioPendiente + fragmento.texto
      else rojo = { texto: fragmento.texto, parrafo }
      espacioPendiente = ''
    } else if (rojo && !fragmento.texto.replace(/[\s ]/gu, '')) {
      espacioPendiente += fragmento.texto
    } else {
      cerrarTramo()
    }
    if (fragmento.finDeParrafo) {
      cerrarTramo()
      parrafo++
    }
  }
  cerrarTramo()

  titulo = espacios(titulo)
  if (!titulo) avisos.push('No encontré un título con el estilo Título 1. La portada queda sin título.')

  const citas: Propuesta[] = []
  for (let indice = 0; indice < tramos.length; indice++) {
    const partes = [tramos[indice].texto]
    // Un verso largo puede quedar partido en dos párrafos rojos: el primero abre « y el
    // siguiente cierra ». Se unen para no crear dos tarjetas con media cita cada una.
    if (abreSinCerrar(partes[0])) {
      const siguiente = tramos[indice + 1]
      if (siguiente && siguiente.parrafo !== tramos[indice].parrafo && cierraAbierta(siguiente.texto)) {
        partes.push(siguiente.texto)
        indice++
      } else {
        avisos.push(`La cita ${citas.length + 1} abre « y no la cierra. Revisa que esté completa.`)
      }
    }
    const limpias: string[] = []
    for (const parte of partes) {
      const limpia = limpiar(parte)
      // Un trozo rojo sin letras suele ser una comilla o un punto que quedó con color.
      // Se descarta, pero se avisa: nada del guion desaparece sin que Javier lo sepa.
      if (letra.test(limpia)) limpias.push(limpia)
      else avisos.push(`Se descartó un trozo en rojo sin letras (“${muestra(parte)}”)${citas.length ? `, después de la cita ${citas.length}` : ', antes de la primera cita'}.`)
    }
    if (!limpias.length) continue
    const texto = limpias.join('\n')
    const anterior = citas.at(-1)
    // Se marca y no se borra: a veces el verso se repite a propósito para comentarlo aparte.
    const repetida = !!anterior && palabras(anterior.texto).includes(palabras(texto))
    citas.push({ texto, repetida })
  }

  return { titulo, citas, avisos }
}
