# Encargo 4: efectos de portada, imagen, video, despedida, resaltado y el marco de viñeta

Rama: `efectos-y-marco`. Entrega: un PR contra `main`, sin mezclar.

## De dónde sale

El estudio `estudios/diseno-tarjetas/ESTUDIO.md` (PR 2) propuso efectos nuevos para las tarjetas que no
son citas y tres marcos de pantalla completa. Las citas ya están hechas (encargo 3, PR 3, en `main`).
Javier vio los videos sobre su cámara real y aprobó el 14-12:

- **Portada · Apertura** (`efectos/propuesta-portada-apertura.mp4`).
- **Imagen · Revelado de copia** (`efectos/propuesta-imagen-revelado.mp4`), y lo mismo para el video
  (`efectos/propuesta-video-revelado.mp4`).
- **Despedida · Cierre de telón** (`efectos/propuesta-despedida-cierre.mp4`), **sin apagarse sola**
  (ver Despedida).
- **Resaltado · Marcatexto** (`efectos/propuesta-resaltado-marcatexto.mp4`).
- **Marco A · Viñeta** (`marco-vineta-*.png`). B (franja) y C (margen de papel) quedan fuera.

Las medidas, letras, curvas y tiempos salen de la tabla «Efectos propuestos para el resto de las
tarjetas» y de «Marco de pantalla completa» del estudio, y del código que los dibuja en
`estudios/diseno-tarjetas/maquetas/variantes.js`, `variantes.css` y `captura.cjs`. Esos videos son la
referencia: el resultado en Margen tiene que verse igual.

## Lo que ya existe y no se rompe

- `entranceEffects` en `src/model.ts` y el selector «Efecto de entrada» del editor, que se muestra en
  portada, imagen y video. **Los efectos nuevos se suman a esa lista**; los cinco actuales siguen.
  Un episodio guardado con `editorial`, `gallery`, `fade`, `rise` o `reveal` se abre y se ve igual
  que hoy.
- «Probar efecto» del editor reproduce también los efectos nuevos.
- Recargar la Fuente de navegador de OBS o cambiar de escena muestra la tarjeta ya entrada, sin
  animación y sin audio (el `reconnecting` de `src/overlay.ts`). Vale para todos los efectos nuevos y
  para el marco.
- `↑` oculta y recupera con fundido; recuperar no repite la entrada.
- Posición y tamaño por tarjeta (`layout`, arrastrar, restaurar) y tamaño de letra (`textSize`) siguen
  funcionando en las tarjetas con efecto nuevo.
- La apertura solo con cámara (`appearance.cameraOpening`) sigue igual.

## Portada · Apertura

- Nuevo valor en `entranceEffects`: `apertura: 'Apertura'`.
- Lo que dibuja, del estudio: velo desde la esquina superior izquierda (1400 ms), filete ocre de
  5,4 cqw, título en **Cormorant Garamond cursiva 600 a 6,1 cqw**, palabra por palabra de desenfoque de
  10 px a foco (1300 ms, escalonado 110 ms), y el subtítulo (`card.text`) en Lora cursiva a 1,9 cqw en
  ocre claro, al final. Arriba a la izquierda, 52 cqw de ancho. Duración total 4,6 s.
- **Sin el antetítulo «Un videoensayo»**: era texto de relleno de la maqueta. La portada muestra solo
  lo que tiene el episodio, título y subtítulo. Si el subtítulo está vacío no queda el hueco.
- **Pegar guion** crea la portada con `entranceEffect: 'apertura'` (hoy pone `'editorial'`, en
  `src/editor.ts`, función de pegar guion). Una portada nueva creada a mano también nace con Apertura.

## Imagen y video · Revelado de copia

- Nuevo valor en `entranceEffects`: `revelado: 'Revelado de copia'`. Se ofrece en imagen y en video,
  no en portada.
- Lo que dibuja, del estudio: la foto en un paspartú marfil de 0,8 cqw entra sobreexpuesta (brillo 1,9,
  contraste 0,6, saturación 0,4) y se revela en 1700 ms. El pie (título en Lora cursiva) entra a los
  1300 ms. Si el título está vacío, no hay pie.
- **Imagen:** además se acerca de 1,07 a 1 en 9 s, una sola vez. Es la única cosa que se mueve con la
  tarjeta a la vista, como el acercamiento lento que ya existe.
- **Video:** el revelado es solo de entrada: el filtro se aplica al cuadro quieto y se termina antes de
  que Javier lo reproduzca con `↓`. **Nunca hay filtro sobre el video en marcha** y no hay
  acercamiento. El reproductor (parlante, barra, tiempo) se queda como hoy, en el pie. Al terminar el
  video se mantiene el último cuadro, como hoy.
- El video asociado a una cita (`companionCard`) no cambia: sigue con su fundido.
- Imágenes y videos nuevos nacen con `revelado`.

## Despedida · Cierre de telón

- Se dibuja siempre así; la despedida no tiene selector de efecto hoy y no se le agrega.
- Lo que dibuja, del estudio: velo desde abajo a la izquierda, el título (`card.title`) en Cormorant
  Garamond palabra por palabra, y el texto (`card.text`) como firma en Inter versalitas que cierra su
  espaciado. Sin la etiqueta «Margen» encima. Lo que esté vacío no se dibuja ni deja hueco.
- **Decisión de Javier: no se apaga sola.** El apagado automático a los 3,4 s del video **no se
  hace**. La despedida queda en pantalla hasta que Javier pase o la oculte, como el resto. Al salir
  usa la salida común de las citas.
- «Gracias por acompañarme» era texto de la maqueta: el texto es el que tenga la tarjeta.

## Resaltado · Marcatexto

- `highlightMode` suma `'marker'`. El selector «Al destacar la frase» queda: **Marcatexto**, Subrayar,
  Ampliar frase. Las citas sin `highlightMode` se dibujan como hasta hoy (subrayado), para que un
  episodio guardado no cambie. Una cita nueva (Pegar guion o «+») nace con `marker`.
- Lo que dibuja, del estudio: una barra ocre al 34 % de 0,34 em de alto **barre la frase** renglón por
  renglón (750 ms por renglón, 300 ms entre renglones) y el resto de la cita baja al 50 % de su
  opacidad de letra. En **Página** la barra es el ocre cálido de la maqueta.
- Funciona en las cinco variantes de cita. No mueve la tarjeta ni el texto: solo pinta detrás.
- Quitar el resaltado lo deshace con la misma curva, al revés. Cada visita a la tarjeta empieza sin
  resaltar, como hoy.

## Marco A · Viñeta

- `Appearance` suma `frame?: 'vineta'`. Sin el campo, no hay marco: los episodios guardados no
  cambian.
- En los ajustes del episodio, una casilla **Marco de viñeta** junto a «Empezar solo con cámara», con
  su efecto visible en la vista previa del editor.
- Lo que dibuja, del estudio: oscurecimiento radial de los bordes al 42 %, filete marfil de 1 px al
  16 % a 2,2 cqw del borde y cuatro marcas de corte ocre de 1,2 cqw. Cuando hay una **cita** a la
  vista, suma el oscurecimiento suave del lado izquierdo (lineal de 18 % a 0 %, hasta el 45 % del
  ancho), que entra y sale con la cita.
- Va en la misma Fuente de navegador, **debajo** de la tarjeta.
- Aparece con un fundido de 1,6 s al empezar la grabación y se queda quieto. `↑` oculta la tarjeta,
  **no** el marco. Sin sesión activa la salida sigue transparente y silenciosa: el marco tampoco se ve.
- Al recargar la fuente en OBS, el marco aparece ya puesto, sin fundido.

## Fuentes

Cormorant Garamond 600 cursiva ya está en `ui/fonts/` desde el encargo 3. Si falta algún peso que
usen estos efectos (por ejemplo Inter 600 para la firma), se agrega igual que en el encargo 3: woff2
local, en `staticFiles` de `src/server.ts` y en `scripts/build.mjs`.

## `AGENTS.md`

En «Identidad visual»: la portada con Apertura, imagen y video con Revelado, despedida con Cierre de
telón, el marcatexto, y que **el marco de viñeta es la única excepción a «el resto del lienzo debe ser
transparente»**, decidida por Javier el 14-12 y apagada salvo que el episodio la active. No tocar las
demás secciones.

## Pruebas

Solo de lógica, nada de posiciones ni orden visual:

- Un episodio guardado con los efectos actuales (`editorial`, `gallery`), sin `highlightMode` y sin
  `frame` se abre, valida y conserva esos valores.
- La validación acepta `apertura`, `revelado`, `marker` y `frame: 'vineta'`, y rechaza
  `frame: 'otro'` y `highlightMode: 'otro'`.
- Pegar guion sobre `test/fixtures/guion-clipboard.html` crea la portada con `apertura` y las citas
  con `marker`.
- `npm test` pasa entero.

## Verificación que entregas

- Capturas a 1920×1080 dibujadas por **el código de Margen** (`dist/`), sobre
  `fondos/placa-oscura.png`, en `estudios/diseno-tarjetas/implementado/efectos-2/`:
  - tira de cuadros de cada efecto nuevo (portada, imagen, video, despedida, marcatexto en Grafito y
    en Página);
  - el marco solo, con una cita Grafito y con una Epígrafe.
- Lo que no pudiste comprobar, dicho al final del PR. Windows y OBS los pruebo yo.

## Lo que no se hace

- Nada de los marcos B y C ni del ajuste «cámara clara / oscura».
- No cambia nada de las citas salvo el marcatexto.
- Ningún cambio en el control Android, la grabación de audio ni los atajos.
- Sin dependencias nuevas.
