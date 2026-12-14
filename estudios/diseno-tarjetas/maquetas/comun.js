// Piezas compartidas por las maquetas del estudio (no es código de Margen).

export const citas = {
  // Un verso de la milonga de José Larralde que está en test/fixtures/guion-clipboard.html.
  corta: { texto: 'No choco por chocador aunque algún machucón tengo', autor: 'José Larralde' },
  // Primer cuarteto del soneto I de «Los sonetos de la muerte» (Gabriela Mistral, 1914).
  larga: {
    texto: 'Del nicho helado en que los hombres te pusieron,\nte bajaré a la tierra humilde y soleada.\nQue he de dormirme en ella los hombres no supieron,\ny que hemos de soñar sobre la misma almohada.',
    autor: 'Gabriela Mistral, «Los sonetos de la muerte»',
  },
}

export const params = new URLSearchParams(location.search)

// Pone el cuadro de cámara de fondo. Si hay un cuadro real (fondos/real-*.png), lo prefiere.
export async function ponerFondo(tono) {
  const img = document.getElementById('camara')
  const real = new URL(`../fondos/real-${tono}.png`, import.meta.url)
  const existe = await fetch(real, { method: 'HEAD' }).then(r => r.ok, () => false)
  img.src = existe ? real.href : new URL(`../fondos/placa-${tono}.png`, import.meta.url).href
  await img.decode().catch(() => {})
}

// Congela todas las animaciones Web Animations en t = 0 y deja una función para mover el
// tiempo a mano. Así una secuencia de cuadros es exacta, sin depender de la velocidad del equipo.
export function congelar() {
  const anims = document.getAnimations()
  for (const a of anims) a.pause()
  window.ir = t => {
    for (const a of document.getAnimations()) { a.pause(); a.currentTime = t }
    const reloj = document.getElementById('reloj')
    if (reloj) reloj.textContent = `${(t / 1000).toFixed(2).replace('.', ',')} s`
  }
  window.ir(0)
}
