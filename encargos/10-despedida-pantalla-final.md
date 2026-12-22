# Encargo 10: despedida con espacio para la pantalla final de YouTube

Rama nueva desde `main` (1bbbffd o posterior): **`despedida-pantalla-final`**. Un PR nuevo, independiente del encargo 9.

Lee AGENTS.md antes de empezar. No mezcles ni toques main: Claude Code revisa y prueba en el PC de Javier. Trabaja en
una copia propia del repositorio, nunca en `C:\Users\56990\Desktop\Margen`. Commits solo a nombre de Javier Arriagada,
con el correo que ya usan los commits del repositorio y sin Co-Authored-By. Sin dependencias nuevas, sin servicios
externos y sin conexión a internet. Comentarios en español que expliquen el porqué. No subas grabaciones, canciones ni
fotogramas de Javier.

## Lo que se pide

La despedida suma una composición a elegir en el editor, con la etiqueta «Composición»: «Cierre de telón» (la de hoy) y
«Pantalla final de YouTube». Los episodios nuevos parten con «Pantalla final de YouTube». Los guardados que no tengan el
dato siguen exactamente como hoy.

Medidas, en porcentaje del lienzo 16:9:

- Video recomendado: 16:9, izquierda 5 %, arriba 12 %, ancho 36 %, alto 36 %.
- Suscribirse: círculo, izquierda 5 %, arriba 58 %, ancho 10 % (alto 17,78 %).
- Frase: a la derecha del círculo, desde 17 % y con ancho de 30 %, centrada en vertical con el círculo (centro en
  66,9 %). La firma va debajo de la frase. Mantiene la letra, el ícono y la entrada palabra por palabra de hoy. No lleva
  la regla ocre.
- Velo: desde el borde izquierdo, cubre los dos espacios y la frase y se desvanece antes de llegar al presentador, que
  está a la derecha. Punto de partida: `radial-gradient(ellipse 75% 135% at 0% 60%, sombra al 80 %, sombra al 55 % en
  45 %, transparente en 78 %)`, ligado a la opacidad de fondo de la tarjeta.

Comportamiento:

- Los dos espacios se marcan con línea punteada ocre y las etiquetas «Video recomendado» y «Suscribirse» solo en la
  vista previa del editor. Nunca salen por la fuente de OBS ni se graban.
- La tarjeta se puede mover, redimensionar y restaurar como hoy. Los espacios marcados no se mueven. Restaurar vuelve a
  la posición de la composición elegida.
- Cambiar de composición conserva el texto, la firma, el ícono y el tamaño de letra, y quita la posición manual para que
  la nueva composición se vea en su lugar.
- El aviso de texto desbordado funciona también aquí. Una frase que invade uno de los dos espacios cuenta como desborde.
- Bajo el selector, con esta composición: «Deja esta tarjeta en pantalla entre 5 y 20 segundos al terminar el video.
  Después, en YouTube Studio, agrega el video recomendado y el botón de suscribirse en los espacios marcados.»
- No uses el logo ni los gráficos de YouTube.

## Pruebas, solo de lógica

- Un episodio nuevo parte con la composición nueva y uno guardado sin el dato conserva la de hoy.
- La elección se guarda y se reabre, y se rechaza un valor desconocido o puesto en otra tarjeta.
- Cambiar de composición quita la posición manual y conserva lo demás.
- Los espacios marcados no forman parte de lo que recibe OBS.

Nada de pruebas de posición ni de apariencia: lo visual lo juzga Javier.

## Entrega

- `npm test` completo, con el resultado en el PR.
- Actualiza AGENTS.md solo en las líneas que cambian de comportamiento.
- Capturas de la vista previa y de la salida de OBS sobre fondo claro y oscuro, sin imágenes de Javier.
- Di qué probaste en la aplicación y qué no pudiste probar.

Fuera del encargo: transcripción automática, contador de tiempo, revisión antes de grabar, tipos de tarjeta nuevos y
cambios en el tope de 7 segundos, en los atajos o en el control Android.
