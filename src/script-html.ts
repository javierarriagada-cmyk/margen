import type { Fragmento } from './script-import.js'

// Recorrido del HTML que deja Google Docs en el portapapeles. Vive aparte de editor.ts para
// poder probarlo con el HTML real de test/fixtures sin cargar toda la ventana del editor.

// Elementos que cierran un párrafo del guion. Docs usa <p> y <h1>…<h6>; el resto se tolera
// por si el guion trae listas o tablas.
const bloques = new Set(['P', 'DIV', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'LI', 'BLOCKQUOTE', 'PRE', 'TD', 'TH', 'TR', 'UL', 'OL', 'TABLE'])
const ignorados = new Set(['HEAD', 'SCRIPT', 'STYLE', 'TEMPLATE', 'TITLE', 'NOSCRIPT'])

// Se lee el atributo style a mano, y no element.style.color, para no depender de cómo cada
// motor normaliza el color; además el patrón evita confundir color con background-color.
function colorEnLinea(elemento: Element) {
  const encontrado = /(?:^|;)\s*color\s*:\s*([^;]+)/i.exec(elemento.getAttribute('style') ?? '')
  return encontrado ? encontrado[1].trim() : null
}

function componentes(color: string): number[] | null {
  const valor = color.toLowerCase().replace(/\s*!important$/, '').trim()
  if (valor === 'red') return [255, 0, 0]
  const hex = /^#([0-9a-f]{3,8})$/.exec(valor)?.[1]
  if (hex && (hex.length === 3 || hex.length === 4)) return [...hex.slice(0, 3)].map((digito) => parseInt(digito + digito, 16))
  if (hex && (hex.length === 6 || hex.length === 8)) return [0, 2, 4].map((inicio) => parseInt(hex.slice(inicio, inicio + 2), 16))
  const rgb = /^rgba?\(\s*(\d+(?:\.\d+)?)\s*[,\s]\s*(\d+(?:\.\d+)?)\s*[,\s]\s*(\d+(?:\.\d+)?)/.exec(valor)
  return rgb ? rgb.slice(1, 4).map(Number) : null
}

// Javier marca las citas en rojo puro, pero un copiar y pegar o un tema de Docs puede dejar
// un tono vecino; por eso se acepta un rango y no solo #ff0000.
export function esRojo(color: string) {
  const rgb = componentes(color)
  return !!rgb && rgb[0] >= 200 && rgb[1] <= 80 && rgb[2] <= 80
}

export function scriptFragments(html: string, parser: Pick<DOMParser, 'parseFromString'>): Fragmento[] {
  const documento = parser.parseFromString(html, 'text/html')
  const fragmentos: Fragmento[] = []
  const cerrarParrafo = () => {
    const ultimo = fragmentos.at(-1)
    if (ultimo) ultimo.finDeParrafo = true
  }

  const recorrer = (nodo: Node, rojo: boolean, titulo: boolean, enBloque: boolean) => {
    // Se comparan números y no Node.TEXT_NODE para no exigir esa global fuera del navegador.
    if (nodo.nodeType === 3) {
      const texto = nodo.nodeValue ?? ''
      if (texto) fragmentos.push({ texto, rojo, titulo, finDeParrafo: false })
      return
    }
    if (nodo.nodeType !== 1) return
    const elemento = nodo as Element
    const nombre = elemento.tagName.toUpperCase()
    if (ignorados.has(nombre)) return
    if (nombre === 'BR') {
      // Dentro de un párrafo, un salto manual (Mayús+Intro) es un corte de verso; entre
      // párrafos, Docs lo usa solo como espacio en blanco.
      if (enBloque) fragmentos.push({ texto: '\n', rojo, titulo, finDeParrafo: false })
      else cerrarParrafo()
      return
    }
    if (nombre === 'HR') { cerrarParrafo(); return }
    // El color más cercano manda: un <span> negro dentro de un párrafo rojo deja de ser cita.
    const propio = colorEnLinea(elemento)
    const esBloque = bloques.has(nombre)
    if (esBloque) cerrarParrafo()
    for (const hijo of elemento.childNodes) {
      recorrer(hijo, propio === null ? rojo : esRojo(propio), titulo || nombre === 'H1', enBloque || esBloque)
    }
    if (esBloque) cerrarParrafo()
  }

  recorrer(documento.body, false, false, false)
  cerrarParrafo()
  return fragmentos
}
