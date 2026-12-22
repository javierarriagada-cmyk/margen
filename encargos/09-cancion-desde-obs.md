# Encargo 9: la canción desde una grabación de OBS, y «Pegar tiempos»

Rama nueva desde `main` (1bbbffd o posterior): **`cancion-desde-obs`**. Un PR nuevo, independiente del encargo 10.

Lee AGENTS.md antes de empezar. No mezcles ni toques main: Claude Code revisa y prueba en el PC de Javier. Trabaja
en una copia propia del repositorio. Commits solo a nombre de Javier Arriagada, con el correo que ya usan los
commits del repositorio y sin Co-Authored-By. Sin dependencias nuevas, sin servicios externos y sin conexión a
internet. Comentarios en español que expliquen el porqué. No subas grabaciones, canciones ni fotogramas de Javier.

## A. Elegir una grabación de OBS como canción

«Elegir canción» acepta también mp4, mkv, mov y webm con video, además de los audios de hoy. Margen saca el
sonido y lo deja como canción del episodio, sin pasos extra.

- Comprobado en Margen empaquetado, con una grabación de 7,5 minutos: decodeAudioData lee directamente el mp4 y el
  mkv de OBS, en cerca de 1 segundo. No hace falta ffmpeg.
- El video no se guarda en el episodio. Se guarda solo su sonido, como WAV de 16 bits con los canales y la
  frecuencia de lo decodificado, en song/ y con extensión wav. Así el servidor, copySong, la limpieza al abrir y
  el modelo siguen funcionando sin un tipo nuevo. El nombre visible es el del archivo original con extensión .wav.
- encodeClip limita a maxClipBytes (128 MB), que es para tramos. La canción entera necesita su propio camino con
  el límite maxSongBytes: 25 minutos en estéreo son unos 290 MB. No subas maxClipBytes.
- El archivo de origen no se modifica ni se mueve. El editor no recibe acceso a rutas arbitrarias del disco: solo
  puede leer el archivo que se eligió en el diálogo.
- webm puede ser solo audio o traer video. Los webm de solo audio siguen funcionando como hoy.
- El límite del video de origen es 1 GiB. Si pesa más: «La grabación es demasiado grande (más de 1 GiB). Exporta
  solo el audio y elige ese archivo.»
- Si no trae sonido o no se puede leer: «No se pudo leer el sonido de este video. Prueba con otra grabación o con
  un archivo de audio.» Si algo falla, el episodio conserva su canción y sus tramos anteriores, y no quedan
  archivos a medio escribir.
- Mientras trabaja: «Sacando el sonido del video…». La ventana no debe quedar congelada sin aviso.

## B. Volumen nivelado al elegir la canción

- Al elegir cualquier canción, venga de audio o de video, su volumen parte nivelado con levelGain sobre el pico de
  la forma de onda, igual que el botón «Nivelar». Se puede cambiar después como siempre.
- gainMax sube de 12 a 24. La grabación de prueba tiene un pico de −16,7 dB y necesita unos +16 para llegar a −1.
  gainMin queda en −12.
- Los episodios guardados conservan el volumen que tienen: nada se nivela solo al abrirlos.
- El aviso final dice el volumen aplicado, por ejemplo: «Canción lista, nivelada en +16 dB. Pulsa Marcar tramos
  para cortarla por tarjeta y guarda el episodio para conservarla.»

## C. Botón «Pegar tiempos» en el panel «Canción del episodio»

Abre un cuadro con un área de texto, donde Javier pega una lista con una línea por tarjeta. Es solo texto: Margen
no transcribe nada.

Formato:

```
P  0:12,3 - 0:19,0
1  1:05,2 - 1:12
2  72,5 - 78,1
```

- P es la portada. El número es el de la cita, el mismo que muestra la lista del panel.
- Los tiempos van en m:ss, h:mm:ss o segundos, con un decimal opcional, y aceptan coma o punto. Entre inicio y
  final se acepta guion, raya (– o —) o espacios. Se ignoran las líneas vacías.
- Antes de aplicar muestra el resumen: cuántos tramos se reconocieron, cuáles reemplazan uno existente y cuáles se
  acortan a 7 s.
- Los tramos de más de maxRangeSeconds se acortan con limitRange: el inicio queda y el final pasa a inicio + 7 s.
  No es un error.
- Son errores: una línea que no se entiende, una tarjeta que no existe, una tarjeta repetida, un final que no es
  posterior al inicio y un tiempo fuera de la canción (songEnd). Cada error se muestra con su número de línea y el
  motivo. Con algún error no se aplica nada y el texto pegado se conserva para corregirlo.
- «Aplicar» pone todos los tramos de una vez. Las tarjetas que no están en la lista conservan el suyo. Los WAV se
  generan por el camino actual (syncSongClips) y nunca queda guardado un tramo con un WAV que no le corresponde.
- «Cancelar» y Esc cierran solo este cuadro, sin cambiar nada ni cerrar el panel. Mientras está abierto, M,
  Espacio y las flechas escriben o mueven el cursor en el texto y no controlan la canción.
- El análisis del texto va en una función pura, separada de la pantalla.

## Pruebas (solo de lógica)

- todos los formatos de tiempo y cada error de la lista;
- acortar a 7 s, reemplazar un tramo y conservar los no mencionados;
- con un error no se aplica nada;
- nivelar un pico de −16,7 dB da +16, y un volumen de 24 es válido y uno de 25 no;
- el WAV de una canción que pasa de 128 MB se acepta y uno sobre maxSongBytes se rechaza;
- al fallar la importación se conservan la canción y los tramos anteriores.

## Entrega

- npm test completo, con el resultado en el PR.
- Actualiza AGENTS.md solo en las líneas que cambian de comportamiento.
- Di qué probaste en la aplicación y qué no pudiste probar.

Fuera del encargo: transcripción automática, contador de tiempo, revisión antes de grabar, tipos de tarjeta nuevos
y cambios en el tope de 7 segundos, en los atajos o en el control Android.
