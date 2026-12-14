# Estudio de diseño de las tarjetas de Margen

Encargo: `encargos/02-estudio-diseno-tarjetas.md` (versión de `main` en el commit `7d2412a`, con los pedidos de Javier del 13-12).
Rama: `estudio-diseno`. **No se tocó el código de Margen**: todo lo de esta carpeta son maquetas y capturas.

Resumen en cinco líneas:

1. La tarjeta actual funciona, pero sobre cámara clara el grafito al 78 % se ve gris sucio y en la estrofa larga el verso que no cabe se corta sin sangría, así que parece un verso nuevo.
2. Propongo una familia de **5 variantes** (Grafito, Verso, Página, Epígrafe y Cierre) que comparten paleta, filete ocre y atribución en Inter versalitas, y se distinguen por el soporte: panel, halo, papel, velo y banda.
3. Todas separan la opacidad del fondo (`--fondo-alpha`) de la de la letra (`--letra-alpha`). Sin fondo, la letra se sostiene con un halo de tres sombras; sobre cámara muy clara, lo que mejor se lee es **letra de tinta con halo marfil**.
4. Cada variante trae su entrada y todas comparten una salida corta. También hay propuestas para portada, imagen, video, despedida y resaltado. Todo quedó grabado en movimiento, lo actual y lo propuesto, en `efectos/`.
5. Una regla sin IA asigna la variante por largo, número de versos, posición y repetición. Para el guion de prueba da **Epígrafe → Página → Verso → Página → Verso → Grafito → Cierre**.

Al final está [qué no pude verificar](#qué-no-pude-verificar). Lo más importante: **no tuve una foto real de una persona hablando a cámara**, así que todo está sobre dos placas dibujadas (ver abajo).

---

## Cómo se hizo y cómo regenerarlo

- **Fondo de cámara.** El entorno de trabajo no podía descargar fotos: Unsplash, Wikimedia y Pexels respondieron 403. Por eso dibujé dos placas en SVG de 1920×1080 ([`fondos/placa.html`](fondos/placa.html)) con un presentador en el centro-derecha (la cara está en x ≈ 1100–1290 px, y ≈ 280–560 px), fondo desenfocado y grano:
  - **clara** ([`fondos/placa-clara.png`](fondos/placa-clara.png)): pared blanca y una ventana casi quemada a la izquierda, justo donde caen las tarjetas. Es el peor caso para letra clara;
  - **oscura** ([`fondos/placa-oscura.png`](fondos/placa-oscura.png)): biblioteca desenfocada con una lámpara cálida a la izquierda.

  Si se guardan dos fotogramas reales como `fondos/real-clara.png` y `fondos/real-oscura.png`, las maquetas los usan en lugar de las placas y basta con volver a capturar.
- **Render.** Las capturas son del motor de Chromium que trae Electron, el mismo de la Fuente de navegador de OBS (aunque no es la misma versión), a 1920×1080 y sin escalar. Las tarjetas actuales usan `dist/card.js` y `dist/ui/card.css` construidos desde `src/card.ts` y `ui/card.css`, es decir, el código real de Margen. Las variantes están en [`maquetas/variantes.css`](maquetas/variantes.css) y [`maquetas/variantes.js`](maquetas/variantes.js), con las mismas unidades de contenedor (`cqw`) que `ui/card.css`.
- **Efectos.** Las animaciones se congelan (Web Animations en pausa) y se avanza el reloj cuadro a cuadro. Así cada efecto queda en una **tira de 8 cuadros** (`efectos/*.png`, con el tiempo abajo a la derecha) y en un **video de 25 cuadros por segundo** (`efectos/*.mp4`, 960×540). Las tiras sirven para comparar de un vistazo y el video para juzgar el ritmo.
- **Para regenerar todo:**
  ```
  npm ci
  npm run build
  npx electron estudios/diseno-tarjetas/captura.cjs            # todo
  npx electron estudios/diseno-tarjetas/captura.cjs --solo=variante-verso
  ```
  En Linux sin pantalla hace falta `xvfb-run -a`. Los videos necesitan `ffmpeg` y, si no está, se guardan los 8 cuadros sueltos. Las maquetas también se pueden abrir a mano con cualquier servidor estático desde la raíz del repositorio, por ejemplo `maquetas/variantes.html?v=verso&fondo=clara&cita=larga&fa=0`. Los parámetros están documentados al principio de `variantes.js`.
- **Peso.** Las PNG de esta carpeta están reducidas a 256 colores con tramado (corte mediano) para no cargar el repositorio con unos 90 MB. Al lado del original no se nota la diferencia, pero si hace falta medir un color exacto conviene regenerar: `captura.cjs` guarda las PNG sin reducir.

Citas de prueba, las mismas en todo el estudio:

- **corta**, un verso: «No choco por chocador aunque algún machucón tengo», de José Larralde (es una de las citas del guion de prueba);
- **larga**, una estrofa de 4 versos con ` / ` convertido en salto de línea: «Del nicho helado en que los hombres te pusieron, / te bajaré a la tierra humilde y soleada. / Que he de dormirme en ella los hombres no supieron, / y que hemos de soñar sobre la misma almohada.», de Gabriela Mistral, «Los sonetos de la muerte».

---

## 1. Estado actual

Tarjeta de cita de un episodio nuevo, con los valores de `src/store.ts` (`size: 36`, `opacity: 78`) y el título vacío, como la deja Pegar guion.

| | Cámara clara | Cámara oscura |
|---|---|---|
| Cita corta | ![actual corta clara](actual-corta-clara.png) | ![actual corta oscura](actual-corta-oscura.png) |
| Cita larga | ![actual larga clara](actual-larga-clara.png) | ![actual larga oscura](actual-larga-oscura.png) |

Lo que se ve:

- **Sobre cámara clara, el grafito al 78 % se vuelve gris medio.** La pared blanca se mezcla con el panel y la tarjeta parece una mancha más que un objeto. Sobre cámara oscura el mismo panel se ve bien.
- **El verso largo se corta sin sangría.** En la estrofa de Mistral, «hombres te pusieron,» empieza en el mismo margen que «te bajaré…», así que el espectador lee ocho versos donde hay cuatro. Es el cambio más barato y de más efecto: sangría francesa en el verso que no cabe.
- **Comillas inglesas (“ ”)** en una tarjeta en español. Lo editorial en castellano son las angulares (« »).
- **La etiqueta «CITA»** encima de cada cita repite lo evidente y le roba la primera línea al texto.
- **Sin atribución en las citas importadas.** La tarjeta muestra el título de la cita como dato al pie, pero Pegar guion lo deja vacío, así que las citas del guion salen sin autor. En un videoensayo, la fuente es parte de la cita (ver el punto 9 de referentes). En estas capturas lo dejé vacío, como queda al pegar un guion.
- El tamaño (36 cqw) y la posición (izquierda, centrada en alto) respetan bien la cara del presentador.

### Efectos actuales, en movimiento

Cada fila enlaza la tira de 8 cuadros y el video. Los nombres de efectos y duraciones salen de `src/model.ts` y `src/card.ts`.

| Efecto | Qué hace hoy | Tira | Video |
|---|---|---|---|
| Cita · fundido | La capa entera pasa de 0 a 1 en 1600 ms (`ease-in-out`). | [tira](efectos/actual-cita-fundido.png) | [mp4](efectos/actual-cita-fundido.mp4) |
| Cita · ascenso suave | Fundido más un desplazamiento de 1,6 cqw hacia arriba. | [tira](efectos/actual-cita-ascenso.png) | [mp4](efectos/actual-cita-ascenso.mp4) |
| Cita · revelado lateral | `clip-path` que abre de izquierda a derecha. | [tira](efectos/actual-cita-revelado.png) | [mp4](efectos/actual-cita-revelado.mp4) |
| Cambio de cita | El panel se estira a la medida nueva en 1550 ms. El texto viejo se va en 650 ms y el nuevo entra en 1100 ms. | [tira](efectos/actual-cambio-de-cita.png) | [mp4](efectos/actual-cambio-de-cita.mp4) |
| Resaltado · subrayado | Subrayado suave por transición CSS de 1 s. | [tira](efectos/actual-resaltado-subrayado.png) | [mp4](efectos/actual-resaltado-subrayado.mp4) |
| Resaltado · ampliación | Las palabras vuelan a un foco a 1,5 em en 1450 ms. | [tira](efectos/actual-resaltado-ampliacion.png) | [mp4](efectos/actual-resaltado-ampliacion.mp4) |
| Portada · título por capas (`editorial`) | Filete que crece en 1250 ms, palabras con máscara en 2100 ms escalonadas y subtítulo que desliza en 1650 ms desde los 1300 ms. | [tira](efectos/actual-portada-capas.png) | [mp4](efectos/actual-portada-capas.mp4) |
| Portada · fundido | Fundido de la capa. | [tira](efectos/actual-portada-fundido.png) | [mp4](efectos/actual-portada-fundido.mp4) |
| Imagen · galería (`gallery`) | Recorte que abre desde el centro en 2400 ms y acercamiento de 1,04 en 8 s. | [tira](efectos/actual-imagen-galeria.png) | [mp4](efectos/actual-imagen-galeria.mp4) |
| Video · fundido | Fundido de la capa. Lo simulé con una imagen porque no había un video de prueba. | [tira](efectos/actual-video-fundido.png) | [mp4](efectos/actual-video-fundido.mp4) |
| Despedida · fundido | Fundido de la capa. | [tira](efectos/actual-despedida-fundido.png) | [mp4](efectos/actual-despedida-fundido.mp4) |

Lectura: los efectos están bien hechos técnicamente (curvas suaves, sin saltos), pero **todos mueven la tarjeta como un bloque**. El texto nunca se lee en el orden en que se dice, que es lo que separa un efecto de presentación de uno de videoensayo. La portada por capas es lo más trabajado y se nota.

---

## 2. Referentes

Revisé 9 videos de 7 canales. **No pude ver ningún fotograma de YouTube desde el entorno de trabajo**, así que los minutos salen de transcripciones y capítulos publicados (confirmé cada enlace con oEmbed de YouTube). Lo visual (letra, marco y posición) viene de miniaturas, descripciones y entrevistas. Lo marco «sin verificar» donde corresponde, y conviene que Javier abra cada enlace en el minuto indicado antes de tomarlo como dato.

| # | Video | Minuto de la cita | Recurso que interesa | Qué lo hace profesional |
|---|---|---|---|---|
| 1 | Adam Neely, «The Grotesque Legacy of Music as Property» — <https://www.youtube.com/watch?v=MAFUdIZnI5o> | 1:45 (epígrafe de Monk que abre la parte I), 7:07–7:15 Rousseau, 7:46–8:15 Locke, 9:23 Génesis 3:19 | **Epígrafe al abrir cada sección**: la cita marca el capítulo. Letra, marco y duración sin verificar. | La cita ordena el video, no lo adorna. |
| 2 | Canal Encuentro, «Mentira la verdad IV: San Agustín, Confesiones» — <https://www.youtube.com/watch?v=QeTjWYmm6Co> | 8:30 (capítulo «El texto», 8:32), 16:03, 16:19, 22:46. Son paráfrasis orales; no confirmé si hay texto en pantalla. | Las miniaturas del ciclo muestran **anotaciones a mano** (óvalo, subrayado, flecha) sobre una palabra. | La marca a mano dice «esto importa» sin tapar. |
| 3 | Jaime Altozano, «De Tusa al Teorema de Gödel… (con Jorge Drexler)» — <https://www.youtube.com/watch?v=l_2A-QZxbQg> | 0:33 (Tusa), 2:51–3:15, 4:21, 5:19, 5:44–6:19 | Según la miniatura: versos en sans, **el verso activo al 100 % y el resto apagado**, con un recuadro en la palabra clave. | Sigue la voz: se lee lo que se está diciendo. |
| 4 | Philosophy Tube, «Was Nietzsche Woke?» — <https://www.youtube.com/watch?v=oIzuTabyLS8> | 17:32 (*Más allá del bien y del mal*), 17:42 (*La gaya ciencia*) | **La fuente se anuncia antes de la cita**, como antetítulo. Composición en pantalla sin verificar. | El espectador sabe a quién escucha antes de leer. |
| 5 | Like Stories of Old, «Cormac McCarthy's Most Profound Story» — <https://www.youtube.com/watch?v=mxP1MeDYhrc> | 1:46–2:17, 6:32–7:01, 7:19 (*The Crossing*) | Los títulos de capítulo son fragmentos de la cita. La cita larga va sobre imagen, sin panel (sin verificar). | Pocas citas, largas y con silencio alrededor. |
| 6 | Nerdwriter1, «How Tennyson Grieves In Poetry» — <https://www.youtube.com/watch?v=tjZHpUgjmXo> | 0:01–0:38 (poema entero), 1:45–2:10, 2:55–3:03, 5:11, 5:50–5:59 | Según las miniaturas: **serif sobre papel**. El poema es el objeto en pantalla. | El poema se trata como documento, no como subtítulo. |
| 7 | Nerdwriter1, «How Robert Frost Writes A Poem» — <https://www.youtube.com/watch?v=BRHUcU0RgOM> | 0:33 (solo por una transcripción de terceros, Rosetta), capítulo en 3:38 | Miniatura: serif rojo y azul sobre papel manuscrito. **Un material fijo por tipo de texto** (poema y prosa). | Un sistema reconocible, no un estilo por cita. |
| 8 | Einzelgänger — <https://www.youtube.com/watch?v=KDsdLKDHIWI> | 3:50, 5:18, 8:14, 9:05 (solo Rosetta) | Cita breve, centrada y sin marco (sin verificar). Es el referente más débil de la lista. | Austeridad. |
| 9 | Like Stories of Old, «Movie Monologues that Radicalized my Moral Philosophy» — <https://www.youtube.com/watch?v=qJJzA-YWc3s> | 2:47 (solo Rosetta): «We are what we repeatedly do» | Es una frase de Will Durant que suele atribuirse a Aristóteles. Lección: **la atribución tiene que ser exacta**. | — |

Fuentes escritas sobre cómo trabajan:

- entrevista a Adam Neely sobre el montaje y el ritmo: <https://www.spinmagazine.com/2021/04/adam-neely-interview/>;
- Nerdwriter, «A Question About Form»: <https://nerdwriting.substack.com/p/a-question-about-form>;
- The Explainers, sobre Phil Edwards: <https://theexplainers.substack.com/p/making-the-trivialnontrivial-how>.

Lo que tomé de los referentes (recursos, no el look de nadie):

- **Epígrafe con la fuente primero** (1 y 4) → variante Epígrafe y su entrada.
- **Verso activo y resto apagado** (3) → el resaltado propuesto apaga el resto de la cita al 50 %.
- **Marca hecha a mano** (2) → el marcatexto que barre la frase.
- **El poema como objeto, sobre papel** (6 y 7) → variante Página.
- **Un material fijo por tipo de cita** (7) → la regla de alternancia asigna por tipo de cita, no al azar.
- **Atribución exacta** (9) → todas las variantes tienen lugar para el autor y la obra.

---

## 3. Variantes propuestas

Una familia: misma paleta (grafito, marfil y ocre, más un ocre claro `#E3C99E` para letra chica sin panel y una tinta `#201C18` para el papel), el mismo filete ocre como firma y la misma atribución en Inter 500 versalitas con espaciado 0,14 em. Lo que cambia es el soporte de la letra.

Todas las medidas están en `cqw` del lienzo (1 cqw = 19,2 px a 1920×1080) y `u` = 1 cqw.

**Fuentes** (todas con licencia SIL Open Font License 1.1 e incluidas en [`maquetas/fonts/`](maquetas/fonts/), con su `LICENSE.txt`):

- **Lora** 400, 400 cursiva y 500 cursiva. Es la que ya usa Margen. Su licencia reserva el nombre «Lora» (Reserved Font Name), así que si se modifica la fuente hay que cambiarle el nombre.
- **Cormorant Garamond** 500, 500 cursiva y 600 cursiva. Es nueva: la propongo para Verso, Cierre, portada y despedida.
- **Inter** 400, 500 y 600. Es la que ya usa Margen.

### Grafito — la tarjeta actual, afinada

| | Cámara clara | Cámara oscura |
|---|---|---|
| Corta | ![](variante-grafito-corta-clara.png) | ![](variante-grafito-corta-oscura.png) |
| Larga | ![](variante-grafito-larga-clara.png) | ![](variante-grafito-larga-oscura.png) |

- **Posición:** izquierda a 4 cqw, centrada en alto, ancho de 34 cqw.
- **Fondo:** grafito `#202120` al 72 % (`--fondo-alpha`), sin radio, con sombra `0 .4cqw 2cqw` al 25 % del alfa del fondo. Relleno de 2,3 / 2,6 / 2,4 / 2,9 u.
- **Filete:** ocre a la izquierda de 0,21 cqw (4 px) y todo el alto. Reemplaza al filete superior actual.
- **Letra:** Lora cursiva 400, 2,05 u con interlineado 1,42, marfil. **Sangría francesa de 0,9 em** para el verso que no cabe. Comillas « ».
- **Atribución:** Inter 500 a 0,78 u, versalitas con espaciado 0,14 em, en ocre, con una raya de 2,2 u delante.
- **Entrada «verso a verso»** (2,8 s con la estrofa): el panel se abre desde el filete en 750 ms (con 250 ms de espera), el filete crece en 500 ms y cada verso aparece en 900 ms (de desenfoque de 5 px a foco y 0,45 cqw hacia arriba), separados por `min(320 ms, 1300 ms ÷ versos)`. La atribución entra al final. → [tira](efectos/propuesta-grafito-verso-a-verso.png) · [mp4](efectos/propuesta-grafito-verso-a-verso.mp4)
- **Mejor para:** la cita común de 2 a 3 versos. Es la tarjeta de base.
- **Reglas de `AGENTS.md`:** baja el fondo de 78 a 72 % (la regla dice que «parte en 78 %») y cambia el filete superior por uno lateral. Por lo demás, las respeta todas.
- **Sobre cámara clara** sigue viéndose gris, como la actual. Con cámara clara recomiendo subir `--fondo-alpha` a 0,85 o pasar a Página (ver Transparencia).

### Verso — sin panel, letra grande con halo

| | Cámara clara | Cámara oscura |
|---|---|---|
| Corta | ![](variante-verso-corta-clara.png) | ![](variante-verso-corta-oscura.png) |
| Larga | ![](variante-verso-larga-clara.png) | ![](variante-verso-larga-oscura.png) |

- **Posición:** izquierda a 5 cqw, centrada en alto, ancho de 37 cqw.
- **Fondo:** no hay panel. Hay un **halo** difuso, un `radial-gradient` elíptico grafito `rgb(14 13 12)` con alfa = `--fondo-alpha` (0,5 por defecto) en el centro, que baja a ×0,85 al 30 %, ×0,55 al 55 %, ×0,22 al 78 % y ×0,06 al 92 %. Se extiende 5 a 7 cqw por fuera del texto.
- **Filete:** ocre horizontal de 4 u × 0,16 cqw encima del texto.
- **Letra:** Cormorant Garamond cursiva 500, 3,4 u con interlineado 1,1, marfil, `text-wrap: balance`. La sombra tiene tres capas: `0 0 .5em` al 55 %, `0 0 .16em` al 50 % y `0 .03em .08em` al 70 %.
- **Atribución:** Inter versalitas en ocre claro `#E3C99E`, con sombra.
- **Entrada «desenfoque a foco»** (2 s): el halo aparece en 900 ms y el filete se estira en 700 ms. El texto pasa de un desenfoque de 14 px y espaciado de 0,06 em a foco nítido en 1400 ms. → [tira](efectos/propuesta-verso-desenfoque-a-foco.png) · [mp4](efectos/propuesta-verso-desenfoque-a-foco.mp4)
- **Mejor para:** un verso suelto o un estribillo que vuelve. Es la cita que Javier repite y comenta.
- **Reglas de `AGENTS.md`:** no tiene panel (la regla da por hecho un fondo al 78 %) y usa Cormorant Garamond en vez de Lora.
- **Sobre cámara clara** se lee, pero el halo se ve como una nube gris. Ahí conviene la letra de tinta (ver Transparencia) o Grafito.

### Página — papel marfil y tinta oscura

| | Cámara clara | Cámara oscura |
|---|---|---|
| Corta | ![](variante-pagina-corta-clara.png) | ![](variante-pagina-corta-oscura.png) |
| Larga | ![](variante-pagina-larga-clara.png) | ![](variante-pagina-larga-oscura.png) |

- **Posición:** izquierda a 4 cqw, centrada en alto, ancho de 33 cqw.
- **Fondo:** papel marfil `#F3E9D8` al 93 % (`--fondo-alpha`) con textura de ruido SVG al 7 %, radio de 2 px y sombra `0 .5cqw 2.4cqw` al 30 % del alfa. Relleno de 2,4 / 2,6 / 2,3 u.
- **Letra:** Lora 400 recta, 1,72 u con interlineado 1,56, en tinta `#201C18`.
- **Atribución:** Inter versalitas en ocre oscurecido `#7A5A30` (el ocre de Margen no se lee sobre marfil), con un filete de 1 px encima.
- **Entrada «se apoya una hoja»** (2 s): la hoja sube 1,2 cqw y gira de −0,6° a 0° en 900 ms. Los versos aparecen en 600 ms, escalonados hasta 160 ms. → [tira](efectos/propuesta-pagina-se-apoya.png) · [mp4](efectos/propuesta-pagina-se-apoya.mp4)
- **Mejor para:** estrofas largas y textos de 4 versos o más que hay que leer completos. Es **la que mejor se lee sobre cámara clara**.
- **Reglas de `AGENTS.md`:** invierte el contraste (fondo marfil en vez de grafito) con la misma paleta. El fondo parte en 93 %, no en 78 %.

### Epígrafe — abajo a la izquierda, la fuente primero

| | Cámara clara | Cámara oscura |
|---|---|---|
| Corta | ![](variante-epigrafe-corta-clara.png) | ![](variante-epigrafe-corta-oscura.png) |
| Larga | ![](variante-epigrafe-larga-clara.png) | ![](variante-epigrafe-larga-oscura.png) |

- **Posición:** abajo a la izquierda, a 4 cqw del borde izquierdo y 9 cqh del inferior, ancho de 40 cqw.
- **Fondo:** no hay panel. Hay un **velo** que nace en la esquina inferior izquierda (64 × 72 % del cuadro), un `radial-gradient` de `rgb(14 13 12)` con alfa = `--fondo-alpha` (0,74 por defecto), que baja a ×0,85 al 55 %, ×0,35 al 80 % y desaparece al 100 %.
- **Antetítulo:** la atribución va **arriba**, en Inter versalitas ocre claro, con un filete ocre de 3,2 u × 0,14 cqw debajo.
- **Letra:** Lora cursiva 400, 1,95 u con interlineado 1,38, marfil y sombra suave.
- **Entrada «la fuente primero»** (2,4 s): el velo aparece en 900 ms. El autor aparece cerrando el espaciado de 0,32 a 0,14 em en 1000 ms y el filete se estira. Los versos entran desde los 900 ms. → [tira](efectos/propuesta-epigrafe-fuente-primero.png) · [mp4](efectos/propuesta-epigrafe-fuente-primero.mp4)
- **Mejor para:** la primera cita del episodio o la que abre una sección (referentes 1 y 4). Funciona con citas de hasta 3 versos; con la estrofa larga, sobre cámara clara, el renglón de arriba queda fuera del velo y pierde contraste.
- **Reglas de `AGENTS.md`:** cambia de posición (abajo, no centrada) y el velo oscurece parte de la cámara fuera de la tarjeta. Tampoco tapa la cara, pero sí oscurece el hombro del presentador.

### Cierre — columna de alto completo

| | Cámara clara | Cámara oscura |
|---|---|---|
| Corta | ![](variante-cierre-corta-clara.png) | ![](variante-cierre-corta-oscura.png) |
| Larga | ![](variante-cierre-larga-clara.png) | ![](variante-cierre-larga-oscura.png) |

- **Posición:** columna izquierda de alto completo, 46 cqw de ancho, texto centrado en alto, con 5 cqw a la izquierda y 10 u a la derecha.
- **Fondo:** una **banda** con `linear-gradient` horizontal de `rgb(18 18 17)` con alfa = `--fondo-alpha` (0,8 por defecto), plena hasta el 58 % y transparente al 100 %, de modo que no hay borde duro antes de la cara.
- **Filete:** ocre vertical de 0,16 cqw × 5 u.
- **Letra:** Cormorant Garamond cursiva 600, 4 u con interlineado 1,06, `balance`. Si la cita pasa de 2 versos o 110 caracteres, baja a 2,7 u con interlineado 1,16.
- **Entrada «palabra por palabra»** (2,6 s): la banda entra desde −6 cqw en 1000 ms. Cada palabra aparece en 600 ms (de desenfoque de 4 px a foco y 0,15 em hacia arriba), separadas por `min(90 ms, 1400 ms ÷ palabras)`. → [tira](efectos/propuesta-cierre-palabra-por-palabra.png) · [mp4](efectos/propuesta-cierre-palabra-por-palabra.mp4)
- **Mejor para:** la última cita, la frase que cierra el argumento. Una por episodio.
- **Reglas de `AGENTS.md`:** ocupa todo el alto y la banda llega casi a la mitad del cuadro (la regla habla de tarjeta y lienzo transparente). Usa Cormorant Garamond.

### Salida y cambio entre citas, comunes a la familia

- **Salida** (1,8 s con la estrofa): los renglones se van en orden inverso, de abajo hacia arriba, en 450 ms cada uno, separados por 60 ms, con desenfoque de 4 px y 0,25 cqw hacia arriba. Después se van el halo, el velo, la banda o el filete en 600 ms. Grafito y Página además se cierran hacia el filete en 650 ms. Usa la curva `cubic-bezier(.55,0,.75,.2)`, que acelera al irse. Es más corta que la entrada porque Javier ya pasó a otra cosa. → [tira](efectos/propuesta-salida-comun.png) · [mp4](efectos/propuesta-salida-comun.mp4)
- **Cambio entre variantes** (3,4 s): la salida de la cita anterior y la entrada de la nueva con 700 ms de solapamiento. No intento estirar un panel hasta otro, porque entre variantes distintas no hay un panel común. → [tira](efectos/propuesta-cambio-entre-variantes.png) · [mp4](efectos/propuesta-cambio-entre-variantes.mp4)
- Para el **cambio entre dos citas de la misma variante**, el estirado de panel que ya tiene Margen (`changeQuote`) es bueno y lo mantendría, solo con los versos del texto nuevo entrando uno por uno.

### Cuándo conviene cada efecto, ya que Javier comenta la cita en cámara

- **Verso a verso** y **palabra por palabra** siguen la voz. Sirven si Javier **lee la cita en voz alta** al aparecer. Si la tarjeta entra y él sigue hablando de otra cosa, distraen: en ese caso, mejor desenfoque a foco o hoja que se apoya, que terminan en 1 a 2 s y después quedan quietos.
- Ninguna entrada pasa de 2,8 s, ni siquiera con la estrofa larga: el retraso entre versos se acorta solo.
- **Nada se mueve mientras la cita está a la vista.** La única excepción es el acercamiento lento de la imagen, igual que hoy.

---

## Pedidos explícitos de Javier

### Transparencia independiente

Todas las variantes leen dos variables por separado:

- `--fondo-alpha`: la opacidad del panel, el papel, el halo, el velo o la banda;
- `--letra-alpha`: la opacidad de la letra.

**La tarjeta nunca lleva `opacity`**, porque bajaría las dos a la vez. Cuando `--fondo-alpha` baja de 0,4, la letra recibe un halo de tres sombras: un borde corto y denso (`0 .03em .08em` al 80 %), un halo medio (`.25em` al 60 %) y un halo amplio (`.7em` al 45 %).

| | Cámara clara | Cámara oscura |
|---|---|---|
| Grafito con fondo al 25 % | ![](transparencia-grafito-fondo25-clara.png) | ![](transparencia-grafito-fondo25-oscura.png) |
| Grafito sin fondo (solo halo de letra) | ![](transparencia-grafito-sinfondo-clara.png) | ![](transparencia-grafito-sinfondo-oscura.png) |
| Verso sin halo de fondo (solo sombra de letra) | ![](transparencia-verso-sinhalo-clara.png) | ![](transparencia-verso-sinhalo-oscura.png) |
| Grafito sin fondo con **letra de tinta** | ![](transparencia-grafito-sinfondo-tinta-clara.png) | — |

Conclusiones:

- **Sobre cámara oscura, sin fondo se lee perfecto** con el halo de letra. Ahí se puede bajar el fondo a 0 sin perder nada.
- **Sobre cámara clara, letra marfil sin fondo se lee, pero se ve sucia**: el halo oscuro alrededor de cada letra parece una sombra de mala impresión. Lo que funciona es **dar vuelta la letra**: tinta `#201C18` con halo marfil (última fila). Margen no puede saber cuán clara es la cámara, así que propongo un ajuste por episodio, «cámara clara / oscura», que elija letra marfil o de tinta en las variantes sin panel.
- **El desenfoque detrás (`backdrop-filter`) no sirve en OBS**: en una Fuente de navegador solo desenfoca lo que hay dentro de la página, no la cámara que está debajo en la escena, porque la página no ve la cámara. Por eso usé halos y velos, que oscurecen sin necesitar ver la cámara. No lo probé en OBS (ver al final), pero se sigue de cómo OBS compone una Fuente de navegador.

### Efectos propuestos para el resto de las tarjetas

| Pieza | Propuesta | Duración | Tira | Video |
|---|---|---|---|---|
| Portada | **Apertura**: un velo desde la esquina superior izquierda (1400 ms). Antetítulo «Un videoensayo» que cierra su espaciado de 0,6 a 0,3 em. Filete ocre de 5,4 cqw. Título en Cormorant Garamond cursiva 600 a 6,1 cqw, palabra por palabra de desenfoque de 10 px a foco (1300 ms, escalonado 110 ms). Subtítulo en Lora cursiva a 1,9 cqw, en ocre claro, al final. Arriba a la izquierda, ancho de 52 cqw. | 4,6 s | [tira](efectos/propuesta-portada-apertura.png) | [mp4](efectos/propuesta-portada-apertura.mp4) |
| Imagen | **Revelado de copia**: la foto en un paspartú marfil de 0,8 cqw entra sobreexpuesta (brillo 1,9, contraste 0,6 y saturación 0,4) y se «revela» en 1700 ms, mientras se acerca de 1,07 a 1 en 9 s. El pie (título en Lora cursiva y fuente en Inter versalitas) entra a los 1300 ms. | 3 s (y 9 s de acercamiento) | [tira](efectos/propuesta-imagen-revelado.png) | [mp4](efectos/propuesta-imagen-revelado.mp4) |
| Video | Lo mismo que la imagen, con el pie como reproductor (título y tiempo). Lo simulé con una imagen fija: no comprobé cómo se ve sobre un video en marcha. | 3 s | [tira](efectos/propuesta-video-revelado.png) | [mp4](efectos/propuesta-video-revelado.mp4) |
| Despedida | **Cierre de telón**: velo desde abajo a la izquierda, «Gracias por acompañarme» en Cormorant Garamond palabra por palabra y firma en Inter versalitas que cierra su espaciado. A los 3,4 s todo se apaga en 1,4 s y el velo, al final, en 1,8 s. | 5,6 s | [tira](efectos/propuesta-despedida-cierre.png) | [mp4](efectos/propuesta-despedida-cierre.mp4) |
| Resaltado · marcatexto | En lugar del subrayado: una barra ocre al 34 % de 0,34 em de alto **barre la frase** renglón por renglón (750 ms por renglón, separados 300 ms) y el resto de la cita baja al 50 %. En Página, la barra es un ocre más cálido. | 1,5 s | [tira](efectos/propuesta-resaltado-marcatexto.png) | [mp4](efectos/propuesta-resaltado-marcatexto.mp4) |
| Resaltado · ampliación | La frase crece de 1 a 1,2 em dentro de la tarjeta (1100 ms) y el resto baja al 30 % con desenfoque de 2,5 px. **La tarjeta se reacomoda**, así que no conviene en citas que ya llenan su alto. | 1,5 s | [tira](efectos/propuesta-resaltado-ampliacion.png) | [mp4](efectos/propuesta-resaltado-ampliacion.mp4) |

Notas:

- La portada propuesta usa Cormorant Garamond, igual que Verso y Cierre. El título queda considerablemente más grande que en las tarjetas, como pide `AGENTS.md`.
- El marcatexto mantiene la condición de `AGENTS.md` de «no mover la tarjeta». La ampliación propuesta no la cumple, igual que la ampliación actual.

### Marco de pantalla completa

Son tres marcos, todos como capa transparente en la misma Fuente de navegador, debajo de la tarjeta. El nombre de episodio que muestran es el título del guion de prueba.

| Marco | Cámara clara | Cámara oscura |
|---|---|---|
| **A · Viñeta con marcas de corte**, con Grafito | ![](marco-vineta-grafito-clara.png) | ![](marco-vineta-grafito-oscura.png) |
| **B · Franja inferior**, con Página | ![](marco-franja-pagina-clara.png) | ![](marco-franja-pagina-oscura.png) |
| **C · Margen de papel**, con Verso y con Cierre | ![](marco-margen-verso-clara.png) | ![](marco-margen-cierre-oscura.png) |
| A con Epígrafe | ![](marco-vineta-epigrafe-clara.png) | — |

- **A · Viñeta.** Un oscurecimiento radial de los bordes al 42 % (`--marco-alpha`), un filete marfil de 1 px al 16 % a 2,2 cqw del borde y cuatro marcas de corte ocre de 1,2 cqw. **Convive siempre con la tarjeta**. Cuando hay una cita, suma un oscurecimiento suave del lado izquierdo (lineal del 18 % al 0 %, hasta el 45 % del ancho) que ayuda a leer. Es el más discreto y el que menos se nota en tomas largas.
- **B · Franja.** Una banda inferior de 9 cqh con degradado de grafito al 70 %. A la izquierda, el nombre del episodio en Inter 600 a 0,74 cqw en versalitas; a la derecha, el segmento en Lora cursiva a 0,98 cqw («II · La ley y el feudo»). **Va por segmentos**: aparece al empezar un segmento y se oculta durante Epígrafe y Cierre, que usan la parte de abajo o todo el alto.
- **C · Margen de papel.** Una tira marfil al 90 % de 2,6 cqw con textura, cornisa vertical (episodio y autor estudiado) en Inter 600 a 0,62 cqw y folio en Lora cursiva. Las tarjetas se corren 1,4 cqw para no tocarlo. **Convive siempre** y es el que más «identidad de libro» da. Combina mejor con Página y Verso.
- **Reglas de `AGENTS.md`:** los tres pintan fuera de la tarjeta, así que rompen «el resto del lienzo debe ser transparente». Es lo que pide el encargo, pero conviene que Javier lo decida a sabiendas.

---

## 4. Alternancia automática

La regla está en [`maquetas/alternancia.js`](maquetas/alternancia.js), en una función pura, `asignarVariantes(citas)`. Usa solo el texto de cada cita (con `/` ya convertido en salto de línea por Pegar guion), si es repetida y su posición. Mismo guion, misma secuencia, siempre.

1. **Última cita** → Cierre (si pasa de 160 caracteres, Página).
2. **Primera cita** → Epígrafe si tiene hasta 3 versos y 180 caracteres; si no, Página.
3. **Cita repetida** (el estribillo que vuelve) → Verso, para que se reconozca.
4. **Cuatro versos o más, o más de 130 caracteres** → Página.
5. **Un solo verso de hasta 90 caracteres** → Verso.
6. **El resto** → Grafito.
7. **Correcciones de ritmo:** nunca dos Verso seguidos (el segundo pasa a Grafito) y nunca tres iguales seguidas (la tercera alterna entre Grafito y Página). La primera y la última no se corrigen.

Javier puede cambiar a mano la variante de cualquier tarjeta: la regla solo propone al crear el episodio.

**Las 7 citas de `test/fixtures/guion-clipboard.html`.** Las leí con el mismo lector de Pegar guion (`scriptFragments` y `buildScript` de `dist/`), no a mano:

| # | Cita (versos separados por /) | Versos | Caracteres | Variante | Por qué |
|---|---|---|---|---|---|
| 1 | Nubarrón tras nubarrón llovedoras de cinismo / Reliquias de un feudalismo ramificadas en leyes / Reyes que no quieren reyes pero que reinan lo mismo | 3 | 144 | **Epígrafe** | primera cita, corta |
| 2 | Donde termina la idea porque la mesa es dolor / Donde sucumbe la flor de juventud descreída / Allí comienza mi vida de testigo trovador | 3 | 131 | **Página** | más de 130 caracteres |
| 3 | allí comienza mi vida de testigo trovador | 1 | 41 | **Verso** | cita repetida |
| 4 | Donde morir es apenas un proceso inadvertido / Por ley del haber nacido bicho viviente y mortal / Y la gloria es tan cabal como la ley del olvido | 3 | 141 | **Página** | más de 130 caracteres |
| 5 | No choco por chocador aunque algún machucón tengo | 1 | 49 | **Verso** | un verso corto |
| 6 | De cuadrarse me prevengo, de no vivo descuidao / Perro que lo han cascoteao al amague se hace el rengo | 2 | 100 | **Grafito** | el resto |
| 7 | Si no hay pa' comer no como si me enfermo no hago caso | 1 | 54 | **Cierre** | última cita |

Secuencia: **Epígrafe → Página → Verso → Página → Verso → Grafito → Cierre**. Usa las cinco variantes, ninguna se repite seguida y abre y cierra con las dos que marcan estructura.

![Secuencia sobre el guion de prueba](secuencia-guion-clipboard.png)

Con 85 citas, las reglas 4 a 6 hacen casi todo el trabajo. Grafito queda como la tarjeta más frecuente (la de base), Página para lo largo y Verso para versos sueltos y estribillos. Epígrafe y Cierre aparecen una vez cada una. Si Javier quiere un Epígrafe por sección, haría falta que Pegar guion reconozca los títulos de sección del guion, y hoy solo reconoce el título del episodio.

---

## Qué no pude verificar

- **No usé una foto real.** Todo está sobre dos placas dibujadas, porque los bancos de fotos devolvieron 403 desde el entorno de trabajo. El contraste real con piel, ropa y luz de una cámara puede cambiar los porcentajes de fondo y halo. Con dos fotogramas reales en `fondos/real-clara.png` y `fondos/real-oscura.png` se regenera todo con un comando.
- **No lo probé en OBS ni en Windows.** Las capturas son de Chromium dentro de Electron en Linux. La versión del navegador de OBS puede ser otra. En particular, no comprobé el comportamiento de `backdrop-filter` en OBS: lo deduzco de cómo OBS compone las fuentes.
- **Referentes:** no vi ningún fotograma de YouTube. Los minutos salen de transcripciones y capítulos. Los de los videos 7, 8 y 9 solo aparecen en una transcripción de terceros (Rosetta) y pueden estar corridos. La letra, el marco y la duración de cada referente son de miniaturas y descripciones, no del video.
- **Texto de Mistral:** confirmé contra una fuente los dos primeros versos de la estrofa. Los otros dos son de memoria y de un resumen, y vale la pena cotejarlos antes de usarlos fuera de esta prueba.
- **Video:** la tarjeta de video, actual y propuesta, está simulada con una imagen fija.
- **Un detalle de captura:** en las primeras pruebas, un `filter: blur()` sobre una capa grande hacía desaparecer la tarjeta entera en la captura, y lo reemplacé por degradados. No sé si en OBS pasaría lo mismo, pero es una razón más para no usar desenfoques grandes.
- **Placeholders:** el segmento «II · La ley y el feudo», el subtítulo de la portada y «Gracias por acompañarme» los inventé para las maquetas.
