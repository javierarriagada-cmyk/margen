# Encargo 7: ningún tramo de la canción pasa de 11 segundos

Rama: **la misma del PR 5, `cortes-de-la-cancion`**. Se agrega como commits nuevos al PR 5, que sigue sin
mezclar. No abrir otro PR.

## La regla

Decisión de Javier (14-12), por derechos de autor: **ningún tramo de la canción dura más de 11 segundos.**
Si el párrafo dura más, se corta al final: el inicio queda donde está y el final pasa a ser inicio + 11 s.
Se asume siempre, sin preguntar. Es la razón por la que él corta los párrafos como los corta.

Vale para los tramos de la canción (`songRange`), en las citas y en la portada. El audio grabado o importado
aparte, sin `songRange`, no cambia.

## Comportamiento

- Una constante, `maxRangeSeconds = 11` en `src/song.ts`, usada en todos los puntos de abajo.
- **Marcar con M:** si la segunda M llega después de inicio + 11 s, el final queda en inicio + 11 s.
- **Mientras suena después de la primera M:** si la reproducción llega a inicio + 11 s sin segunda M, el
  final se marca solo en ese punto y se pasa a la tarjeta siguiente, igual que con la segunda M. La canción
  sigue sonando.
- **Corregir:** arrastrar o mover con ← → el final más allá de inicio + 11 s lo deja en inicio + 11 s. Mover
  el inicio hacia atrás de modo que el tramo pase de 11 s arrastra el final con él (el tramo queda en 11 s).
- **Escribir Inicio o Final:** el mismo tope; si se escribe un final más largo, queda en inicio + 11 s.
- **Aviso:** cada vez que Margen acorta un tramo, la línea de estado del panel lo dice en una frase corta,
  por ejemplo «Tramo de la cita 8 acortado a 11 s». Nada de diálogos ni confirmaciones.
- **Lista:** cada fila muestra la duración del tramo («9,4 s»), junto a Inicio y Final.
- **Validación (`src/store.ts`):** un tramo de más de 11,0 s se rechaza al guardar. Como el PR 5 no está
  mezclado, no hay episodios publicados con tramos más largos.

## Pruebas (solo de lógica)

- M en orden: inicio 10,0 y segunda M en 25,0 → tramo 10,0 a 21,0.
- Sin segunda M: con inicio en 10,0, llegar a 21,0 cierra el tramo en 21,0 y avanza la tarjeta.
- Arrastrar o escribir el final en 30,0 con inicio 10,0 → 21,0. Mover el inicio de 10,0 a 5,0 con final
  21,0 → 5,0 a 16,0.
- Un tramo de exactamente 11,0 s se acepta; uno de 11,1 s se rechaza al guardar.
- Nada de pruebas de posición o de apariencia: lo visual lo juzga Javier.

## Entrega

- En el informe: qué se probó en la aplicación y qué no.
- `AGENTS.md`: una línea en la sección de la canción: ningún tramo de la canción pasa de 11 segundos; si el
  párrafo es más largo, se corta al final.

## Fuera del encargo

Topes para el audio propio, otros largos configurables, cambios en el control Android y en los efectos.
