# Encargo 6: panel de la canción más cómodo — texto entero, ondas que se arrastran y volumen de la canción

Rama: **la misma del PR 5, `cortes-de-la-cancion`**. Se agrega como commits nuevos al PR 5, que sigue sin
mezclar. No abrir otro PR.

## Lo que pasó

Javier probó el PR 5 en Windows con una canción real, grabada por él, de 25 minutos. Marcó varios tramos y
dijo que en general va bastante bien. Pidió tres cosas, y estas son sus decisiones (14-12):

1. Ver el párrafo entero de cada cita en el panel, para no tener que ir al guion a buscar cuál es.
2. Arrastrar las dos ondas para moverse por la canción.
3. Subir o bajar el volumen de la canción **una sola vez para todo el episodio**, nunca tarjeta por tarjeta,
   para no agregarle trabajo.

Nada más. No agregar atajos nuevos ni otras mejoras al panel.

## 1. El texto de cada cita, entero

Hoy `.song-name`, en la lista, y `.song-marking`, la franja «Marcando: …», muestran una sola línea y cortan
con «…» (`ui/editor.css`, `white-space: nowrap`).

- **Lista:** el texto de la cita usa hasta **3 líneas**, con letra algo más chica que hoy (un punto o dos
  menos; que siga leyéndose cómodo). Si no cabe en 3 líneas, se corta al final de la tercera con «…» y el
  texto completo aparece al pasar el mouse (`title`). La portada sigue mostrando «Portada · título».
- **Franja «Marcando»:** muestra el párrafo completo de la cita que se está marcando, en hasta 3 líneas, con
  el mismo corte. Es lo que Javier mira mientras suena la canción. La franja puede crecer en alto; la onda y
  los botones no deben saltar de lugar cada vez que cambia la cita: reservar el alto de 3 líneas.
- Las filas de la lista, más altas, no deben empujar fuera de la pantalla la onda ni los controles: la lista
  sigue con su propio desplazamiento.

## 2. Arrastrar las ondas

Hoy la onda grande (`#song-zoom`) solo se corre con Shift y la rueda; un clic en una zona vacía lleva la
reproducción a ese punto. En la onda chica (`#song-overview`) un clic elige un tramo o salta.

- **Onda grande:** apretar y arrastrar en una zona **sin borde de tramo** la corre hacia los lados, como un
  mapa (cursor de mano: `grab`, y `grabbing` mientras se arrastra). Un clic **sin movimiento** (menos de unos
  4 px) hace lo de hoy: elige el tramo que está debajo o lleva la reproducción a ese punto. Arrastrar un borde
  de tramo sigue igual que hoy.
- **Onda chica:** el recuadro que marca la parte visible se puede **arrastrar** para recorrer la canción; la
  onda grande lo sigue en vivo. Un clic sin movimiento hace lo de hoy.
- **Seguimiento de la reproducción** (`src/song-panel.ts`, cerca de la línea 568): hoy la vista salta para
  seguir la línea que suena. Si Javier arrastró la vista mientras suena, no debe devolvérsela de golpe. El
  seguimiento se suspende después de un arrastre manual y vuelve con la próxima acción que mueve la
  reproducción: Espacio para reproducir, un clic para saltar, M, elegir un tramo o «Escuchar tramo».
- Los dos arrastres se limitan al largo de la canción (`clampView`).

## 3. Volumen de la canción, uno para todo el episodio

- `EpisodeSong` suma `gain?: number`, en decibeles, de **−12 a +12**, en pasos de **1 dB**. Sin valor, 0. Un
  episodio guardado antes de este cambio se abre igual. La validación de `src/store.ts` rechaza valores fuera
  de rango o no enteros.
- En el panel, junto al nombre de la canción: un control **«Volumen de la canción»** con − y + y el valor
  («+4 dB»), y un botón **«Nivelar»** que calcula la ganancia para que el pico más alto de la canción quede
  cerca de **−1 dB**, redondeada al dB y dentro de ±12. El pico sale de la forma de onda que ya está
  calculada; no hace falta volver a decodificar.
- La ganancia se aplica en **todo** lo que suena desde la canción: al reproducirla en el panel, en «Escuchar
  tramo», en «Escuchar todos seguidos», y al generar cada WAV de tramo (`encodeClip`, junto con el fundido).
  Las dos ondas se dibujan con la ganancia aplicada, para que se vea lo mismo que se oye.
- **Cambiar el volumen regenera los WAV de todos los tramos** del episodio, con la misma regla que hoy para no
  dejar WAV huérfanos. Mientras regenera, se ve el avance («Ajustando volumen: 3 de 8») y el panel no deja
  marcar. Si falla uno, se informa cuál y se conserva el último guardado válido.
- **Saturación:** si con la ganancia elegida el pico pasa de 0 dB, mostrar un aviso corto junto al control
  («Con este volumen se satura en algunas partes») y recortar las muestras a ±1 al generar, como hoy. No
  agregar limitador ni compresor.
- El audio grabado o importado aparte, sin `songRange`, **no** lleva esta ganancia.

## Pruebas (solo de lógica)

- Ganancia: con +6 dB, una muestra de 0,25 sale cerca de 0,5; con −6 dB, cerca de 0,125; con saturación,
  queda recortada en ±1. La ganancia y el fundido se aplican juntos (primera y última muestra en cero).
- «Nivelar»: con un pico conocido en la forma de onda, la ganancia propuesta deja el pico cerca de −1 dB, va
  redondeada y no pasa de ±12.
- Validación: `gain` 13, −13, 2,5 y texto se rechazan; un episodio sin `gain` se abre.
- Cambiar la ganancia regenera todos los WAV de tramos y no deja huérfanos.
- Arrastre: un movimiento de menos de 4 px cuenta como clic; arrastrar nunca saca la vista del largo de la
  canción.
- Nada de pruebas de posición o de apariencia: lo visual lo juzga Javier.

## Entrega

- Capturas en `estudios/cancion/`, regeneradas con `captura.mjs`: el panel con citas de 3 líneas y la franja
  «Marcando» con un párrafo largo, y el control de volumen con su aviso de saturación. **Textos inventados**:
  el repositorio es público y no lleva letras de canciones reales.
- En el informe: qué se probó en la aplicación y qué no.
- `AGENTS.md`: una línea en la sección de la canción, diciendo que el volumen de la canción es uno solo por
  episodio y se aplica a todos sus tramos.

## Fuera del encargo

Atajos nuevos (Javier no los pidió), volumen por tarjeta, limitador o compresor, normalización automática al
elegir la canción, cambios en el control Android y en los efectos.
