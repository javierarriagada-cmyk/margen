# Encargo 5: cortar la canción del episodio en tramos, uno por tarjeta

Rama: `cortes-de-la-cancion`. Entrega: un PR contra `main`, sin mezclar.
**Empezar desde `main` después de que esté mezclado el PR del encargo 4** (los dos tocan la portada en
`src/card.ts`).

## El problema

Cada episodio de Javier sale de **una sola canción**, que puede ser larga (más de 10 minutos). Cada cita
es un párrafo de esa canción. Hoy, para cada cita, importa el archivo entero, escribe Inicio y Final en
el recorte de `src/audio-editor.ts` y adjunta el tramo. Son N importaciones y N recortes por episodio.
Además, el recorte guarda un WAV ya cortado: después solo se puede achicar, nunca alargar.

Javier decidió (14-12): **sin IA y sin servicios externos**, como dice `AGENTS.md`. Lo que se pide es
que el trabajo manual sea rápido y que cada corte se pueda corregir siempre.

## Modelo

- `Episode` suma `song?: { asset: AudioAsset; peaks?: string }`: la canción, copiada **una vez** a la
  carpeta del episodio igual que los audios de hoy. `peaks` es el nombre del archivo con la forma de la
  onda ya calculada (ver Canción larga).
- `Card` suma `songRange?: { start: number; end: number }`, en segundos con una décima. Lo pueden tener
  las **citas** y la **portada**.
- `card.audio` sigue siendo el WAV que suena en la grabación. Cuando la tarjeta tiene `songRange`, ese WAV
  **se genera desde la canción** con el tramo y los fundidos. Cada vez que el tramo cambia, se regenera.
  **No** se reproduce la canción entera cortada en vivo: el WAV propio garantiza que suena una vez, se
  detiene exacto en su final y la barra muestra su duración, como hoy.
- Cambiar un tramo no debe dejar WAV huérfanos acumulándose en la carpeta del episodio.
- La validación de `src/store.ts` acepta los campos nuevos y rechaza tramos con `end <= start`, negativos
  o más allá del largo de la canción. Un episodio guardado antes de este cambio se abre igual.
- Una cita con audio propio (grabado o importado aparte, sin `songRange`) **no se toca**: sigue con el
  recorte de hoy.

## Fundido

Decisión de Javier: **todo tramo sacado de la canción lleva fundido corto**. Entrada de 60 ms y salida
de 800 ms (si el tramo dura menos de 3 s, la salida se acorta a un cuarto del tramo). Lineal en
amplitud está bien. Se aplica al generar el WAV (`src/wav.ts`), no al reproducir. El audio grabado o
importado aparte no lleva fundido.

## Audio en la portada

Decisión de Javier: la portada puede tener su tramo, normalmente un guitarreo sin voz.

- En la grabación, la portada aparece **en silencio** y el tramo suena con `↓`, el parlante o el control
  Android, **igual que una cita**: una vez, se detiene al final, cambiar de tarjeta lo corta, al volver
  empieza de nuevo y solo con acción manual. Mismo camino que hoy en `src/session.ts` (`audio`), que hoy
  solo deja tener audio a las citas.
- **Se ve el reproductor** (parlante, barra y tiempo) en la portada, como en las citas, dibujado para la
  portada con el efecto Apertura del encargo 4: en ocre claro sin caja, alineado con el título, y
  entrando después del subtítulo.
- Recargar la Fuente de navegador de OBS muestra la portada sin animación y sin audio, como el resto.

## El panel «Canción del episodio»

Va en el editor, en los ajustes del episodio. Estado vacío: un botón «Elegir canción» que importa el
archivo (mismos formatos que `audioTypes`). Con canción:

### Las dos ondas

- **Arriba, la canción entera** en una franja delgada con todos los tramos dibujados como franjas ocre
  numeradas (la portada con una P). Clic en un tramo → la vista de abajo salta a él y lo elige. Clic en
  un lugar vacío → la reproducción salta ahí.
- **Abajo, la vista ampliada** donde se ajusta. Zoom con la rueda y con + y −. Mientras suena,
  **la vista sigue la reproducción**. El tramo elegido se ve con los bordes más gruesos.
- Debajo, la lista: Portada y luego las citas en el orden de las tarjetas, cada una con un pedazo de su
  texto, su Inicio y su Final. Las que no tienen tramo dicen «sin tramo».

### Marcar escuchando

- Arriba del panel, siempre visible: **«Marcando: Portada»** o **«Marcando: cita 3 · <primeras palabras>»**.
  Al abrir el panel apunta a la primera tarjeta de la lista sin tramo, empezando por la portada.
- **Una sola tecla** marca: la primera pulsación pone el inicio y la segunda el final, y entonces pasa sola
  a la siguiente tarjeta sin tramo. La tecla es `M`, con el foco en el panel; no choca con escribir en
  el editor ni con los atajos globales de grabación, que no están activos en el editor.
- **Compensación de la mano:** el inicio queda **0,3 s antes** de la pulsación (sin bajar de 0). El final
  queda donde se pulsó.
- Elegir una tarjeta en la lista antes de marcar hace que la próxima marca vaya a ella. Así se marca en
  otro orden o se rehace una.
- Un párrafo que no es cita simplemente no se marca.
- Espacio reproduce y pausa la canción dentro del panel.

### Corregir

En cualquier momento, también días después:

- Arrastrar los bordes de cualquier tramo en la vista ampliada.
- Elegir un borde y moverlo de a 0,1 s con ← → o con los botones «− 0,1 s» y «+ 0,1 s».
- Escribir Inicio y Final en la lista, con el mismo formato de hoy (`parseSeconds`, una décima, coma o
  punto).
- «Escuchar tramo» toca el tramo elegido **ya con sus fundidos**, como va a sonar.
- Quitar el tramo de una tarjeta.
- Los tramos pueden dejar espacios entre sí o solaparse: no hay restricción.
- En la ficha de cada cita y de la portada, cuando el episodio tiene canción, un botón **«Ajustar en la
  canción»** abre el panel con su tramo elegido. En las tarjetas con `songRange` ese botón reemplaza a
  «Recortar audio».

### Revisar todo

- **«Escuchar todos seguidos»** toca los tramos uno tras otro en el orden de las tarjetas, mostrando el
  texto de la que suena, con un silencio de 1 s entre tramos. Se detiene con Espacio o Esc y el panel queda
  en la tarjeta que sonaba, lista para corregir.

### Guardar

- Los cambios de tramos marcan el episodio con cambios sin guardar, como cualquier otra edición. Los WAV
  se generan al guardar o al cerrar el panel, lo que sea más simple, pero **nunca** se guarda un episodio
  con un `songRange` cuyo WAV no corresponda.

## Canción larga

- La forma de la onda (picos, unos pocos miles de valores por minuto) se calcula una vez al elegir la
  canción y se guarda en la carpeta del episodio. Reabrir el episodio no vuelve a decodificar la canción
  para dibujar.
- Prueba obligatoria con una canción de **12 minutos**: el panel abre, hace zoom, arrastra y sigue la
  reproducción sin trabarse. Decir en el PR cuánto tarda en calcular los picos y en generar los WAV.

## Pegar guion

Sin cambios en cómo arma las tarjetas. Si el episodio ya tenía canción y se vuelve a pegar un guion, la
canción se conserva y las tarjetas nuevas nacen sin tramo.

## `AGENTS.md`

En «Flujo de trabajo»: el episodio puede tener una canción; citas y portada toman un tramo de ella con
fundido corto; la portada puede tener audio con el mismo comportamiento manual que las citas. No tocar
las demás secciones.

## Pruebas

Solo de lógica, nada de posiciones ni orden visual:

- Generar el WAV de un tramo da exactamente las muestras del tramo, con la entrada y la salida en
  fundido (primera muestra en 0, última en 0) y el resto intacto.
- Tramo de menos de 3 s: la salida dura un cuarto del tramo.
- Compensación: una pulsación a 0,2 s da inicio 0; a 10,0 s da 9,7.
- La marca alterna inicio y final y pasa a la siguiente tarjeta sin tramo, empezando por la portada.
- Un episodio guardado antes de este cambio se abre y valida.
- La validación rechaza `end <= start`, negativos y tramos fuera de la canción.
- La portada con audio: la sesión la deja lista sin sonar, `audio` la reproduce, cambiar de tarjeta la
  corta.
- `npm test` pasa entero.

## Verificación que entregas

- Capturas a 1920×1080 del panel con una canción de 12 minutos y 8 tramos, de la portada con su
  reproductor y efecto Apertura sobre `fondos/placa-oscura.png`, dibujadas por el código de Margen.
  Van en `estudios/cancion/` dentro del PR. **Ninguna canción va en el repositorio**: usa un audio
  generado en la prueba (tonos o ruido) y bórralo.
- Lo que no pudiste comprobar, dicho al final del PR. Windows, OBS y una canción real los pruebo yo.

## Lo que no se hace

- Nada de IA, reconocimiento de voz ni ajuste automático al silencio: en una canción casi nunca hay
  silencio y calzaría en lugares arbitrarios.
- Ningún cambio en el control Android, los atajos de grabación ni el recorte de audio propio.
- Sin dependencias nuevas.
